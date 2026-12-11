from datetime import date, timedelta
import random
import calendar
import logging

from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.contrib.auth import get_user_model
from django.utils.dateparse import parse_date
from django.utils import timezone
from django.db import models
from django.db.models import Q, Sum

from .models import (
    Group, Investment, Membership, NotificationReadStatus, SettingsAuditLog, JournalEntry,
    PendingStkRequest, Loan, LoanInstallment, MchezoSelection, Notification,
    ContributionObligation, MpesaTransaction, LoanGuarantor, Meeting, Attendance,
    Vote, VoteOption, CastVote, Dispute, Budget, Expense, ApprovalRequest, Flag
)
from .permissions import IsGroupAdmin, IsAdminOnly
from .serializers import (
    GroupSerializer, InvestmentSerializer, MembershipSerializer, SettingsAuditLogSerializer,
    JournalEntrySerializer, CashContributionSerializer, ContributionRowSerializer, LoanSerializer,
    LoanRequestSerializer, LoanInstallmentSerializer, RepaymentSerializer, PenaltyAccrualSerializer,
    NotificationSerializer, ObligationSummarySerializer, MeetingSerializer, AttendanceSerializer,
    VoteSerializer, DisputeSerializer, BudgetSerializer, ExpenseSerializer, ApprovalRequestSerializer,
    FlagSerializer
)
from .services import record_settings_changes
from .balances import member_balance_minor, member_savings_minor, group_totals
from .journal import write_entry
from .contributions import record_cash_contribution, void_contribution
from .mpesa import initiate_stk, handle_callback
from .loans import request_loan, approve_loan, reject_loan, disburse_loan, check_loan_eligibility
from .repayments import record_repayment, accrue_penalties
from .statements import member_statement_csv, group_statement_csv
from .settlement import settle_member_exit
from .obligations import generate_obligations_for_current_period, get_compliance_summary, get_period_dates
from .analytics import calculate_financial_health
from .money import to_display_string

User = get_user_model()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _current_group():
    return Group.objects.first()


def _current_membership(user):
    if not user.is_authenticated:
        return None
    return user.memberships.select_related("group").first()


# ---------------------------------------------------------------------------
# Health & Group
# ---------------------------------------------------------------------------

class HealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"status": "ok", "service": "chama-ledger"})


class GroupView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        membership = _current_membership(request.user)
        if membership and membership.status == Membership.STATUS_PENDING:
            return Response({
                "detail": "Your membership is pending approval.",
                "my_role": None,
                "group": None
            }, status=403)
        return Response({
            "group": GroupSerializer(group).data,
            "my_role": membership.role if membership else None,
        })


class GroupSettingsView(APIView):
    permission_classes = [IsAuthenticated, IsGroupAdmin]

    def patch(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        serializer = GroupSerializer(group, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        record_settings_changes(group, request.data, request.user)
        serializer.save()
        return Response(GroupSerializer(group).data)


# ---------------------------------------------------------------------------
# Members
# ---------------------------------------------------------------------------

class MemberSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        out = []
        for m in Membership.objects.filter(group=group).select_related("user"):
            user = m.user
            active_loans = Loan.objects.filter(
                group=group, member=user, status__in=Loan.ACTIVE_STATUSES
            ).count()
            pending = Loan.objects.filter(
                group=group, member=user, status=Loan.STATUS_REQUESTED
            ).count()
            out.append({
                "email": user.email,
                "full_name": user.full_name,
                "role": m.role,
                "status": m.status,   # <-- FIX: Always return the current status
                "savings_minor": member_savings_minor(group, user),
                "active_loans": active_loans,
                "pending_loan_requests": pending,
            })
        return Response(out)


class MembershipListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        memberships = Membership.objects.select_related("user", "group").all()
        return Response(MembershipSerializer(memberships, many=True).data)


class MembershipStatusUpdateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, member_email):
        group = _current_group()
        try:
            membership = Membership.objects.get(group=group, user__email=member_email)
        except Membership.DoesNotExist:
            return Response({"detail": "Membership not found."}, status=404)

        new_status = request.data.get("status")
        if new_status not in ["active", "suspended"]:
            return Response({"detail": "Invalid status."}, status=400)

        membership.status = new_status
        membership.save()
        return Response({"detail": f"Member status updated to {new_status}."})


class AdminRegisterMemberView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        email = request.data.get("email")
        phone = request.data.get("phone_number")
        name = request.data.get("full_name")

        if User.objects.filter(email=email).exists():
            return Response({"detail": "Email exists"}, status=400)

        import string
        temp_pass = "".join(random.choices(string.ascii_letters + string.digits, k=8))

        user = User.objects.create_user(email=email, password=temp_pass, full_name=name, phone_number=phone)
        user.must_change_password = True
        user.save()

        Membership.objects.create(group=group, user=user, role="member")

        return Response({"detail": "Member created", "temp_password": temp_pass})


class MemberStatementView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, member_email):
        group = _current_group()
        if not request.user.memberships.filter(role="admin").exists():
            if request.user.email != member_email:
                return Response({"detail": "Forbidden."}, status=403)

        try:
            member = User.objects.get(email=member_email)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=404)

        df = parse_date(request.query_params["from"]) if request.query_params.get("from") else None
        dt = parse_date(request.query_params["to"]) if request.query_params.get("to") else None
        return member_statement_csv(group=group, member=member, date_from=df, date_to=dt)


class GroupStatementView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        df = parse_date(request.query_params["from"]) if request.query_params.get("from") else None
        dt = parse_date(request.query_params["to"]) if request.query_params.get("to") else None
        return group_statement_csv(group=group, date_from=df, date_to=dt)


class MemberExitView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, member_email):
        group = _current_group()
        try:
            member = User.objects.get(email=member_email)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=404)
        try:
            entry, settled = settle_member_exit(
                group=group, member=member, treasurer=request.user,
                notes=request.data.get("notes", ""),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(
            {"settled_minor": settled, "journal_entry_id": entry.id},
            status=201,
        )


class MemberNextDueView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        loan = Loan.objects.filter(
            group=group, member=request.user, status__in=Loan.ACTIVE_STATUSES
        ).order_by("-id").first()
        if not loan:
            return Response({"loan": None})
        nxt = loan.installments.filter(
            principal_paid_minor__lt=models.F("principal_due_minor")
        ).order_by("sequence").first()
        if not nxt:
            return Response({"loan_id": loan.id, "next_due": None})
        return Response({
            "loan_id": loan.id,
            "status": loan.status,
            "next_due": {
                "sequence": nxt.sequence,
                "due_date": nxt.due_date,
                "principal_due_minor": nxt.principal_due_minor - nxt.principal_paid_minor,
                "interest_due_minor": nxt.interest_due_minor - nxt.interest_paid_minor,
                "penalty_accrued_minor": nxt.penalty_accrued_minor - nxt.penalty_paid_minor,
            },
        })


# ---------------------------------------------------------------------------
# Profile & Password
# ---------------------------------------------------------------------------

class UpdateProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user
        user.full_name = request.data.get("full_name", user.full_name)
        user.phone_number = request.data.get("phone_number", user.phone_number)
        user.save()
        return Response({"email": user.email, "full_name": user.full_name, "phone_number": user.phone_number})


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        new_password = request.data.get("new_password")

        if not new_password or len(new_password) < 6:
            return Response({"detail": "Password must be at least 6 characters."}, status=400)

        user.set_password(new_password)
        user.must_change_password = False
        user.save()

        return Response({"detail": "Password updated successfully."})


# ---------------------------------------------------------------------------
# Journal & Balances
# ---------------------------------------------------------------------------

class JournalListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)

        qs = JournalEntry.objects.filter(group=group).select_related("member", "created_by")

        if not request.user.memberships.filter(role="admin").exists():
            qs = qs.filter(member=request.user)

        if request.query_params.get("member") and request.user.memberships.filter(role="admin").exists():
            qs = qs.filter(member__email=request.query_params["member"])
        if request.query_params.get("type"):
            qs = qs.filter(entry_type=request.query_params["type"])

        return Response(JournalEntrySerializer(qs[:200], many=True).data)


class MemberBalanceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, member_email):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        try:
            member = User.objects.get(email=member_email)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=404)
        return Response({
            "member": member.email,
            "balance_minor": member_balance_minor(group, member),
            "savings_minor": member_savings_minor(group, member),
        })


class GroupTotalsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        return Response(group_totals(group))


class ReversalView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, entry_id):
        group = _current_group()
        try:
            original = JournalEntry.objects.get(pk=entry_id, group=group)
        except JournalEntry.DoesNotExist:
            return Response({"detail": "Entry not found."}, status=404)
        try:
            entry = write_entry(
                group=group,
                member=original.member,
                entry_type=JournalEntry.TYPE_REVERSAL,
                amount_minor=abs(original.amount_minor),
                method=JournalEntry.METHOD_SYSTEM,
                notes=request.data.get("notes", ""),
                reversal_of=original,
                created_by=request.user,
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(JournalEntrySerializer(entry).data, status=201)


class SettingsAuditView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        logs = SettingsAuditLog.objects.select_related("changed_by").all()[:50]
        return Response(SettingsAuditLogSerializer(logs, many=True).data)


# ---------------------------------------------------------------------------
# Contributions
# ---------------------------------------------------------------------------

class ContributionListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        qs = JournalEntry.objects.filter(group=group).select_related("member", "created_by").order_by("-created_at")

        if not request.user.memberships.filter(role="admin").exists():
            qs = qs.filter(member=request.user)

        return Response(ContributionRowSerializer(qs[:200], many=True).data)


class CashContributionCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)

        serializer = CashContributionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            entry = record_cash_contribution(
                group=group,
                treasurer=request.user,
                member_email=data["member_email"],
                entry_type=data["entry_type"],
                amount_minor=data["amount_minor"],
                reference=data.get("reference", ""),
                notes=data.get("notes", ""),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(ContributionRowSerializer(entry).data, status=201)


class ContributionVoidView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, entry_id):
        group = _current_group()
        try:
            entry = JournalEntry.objects.get(pk=entry_id, group=group)
        except JournalEntry.DoesNotExist:
            return Response({"detail": "Entry not found."}, status=404)
        try:
            reversal = void_contribution(
                entry=entry, treasurer=request.user,
                reason=request.data.get("reason", ""),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(ContributionRowSerializer(reversal).data, status=201)


class ActivityFeedView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        limit = min(int(request.query_params.get("limit", 20)), 100)
        qs = (
            JournalEntry.objects.filter(group=group)
            .select_related("member", "created_by")
            .order_by("-created_at", "-id")[:limit]
        )
        return Response(JournalEntrySerializer(qs, many=True).data)


class MyContributionsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        qs = (
            JournalEntry.objects.filter(group=group, member=request.user)
            .select_related("member", "created_by")
            .order_by("-created_at", "-id")[:200]
        )
        return Response(ContributionRowSerializer(qs, many=True).data)


# ---------------------------------------------------------------------------
# M-Pesa STK Push
# ---------------------------------------------------------------------------

class StkInitiateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)

        member_email = request.data.get("member_email") or request.user.email
        entry_type = request.data.get("entry_type")
        amount_minor = request.data.get("amount_minor")
        phone = request.data.get("phone_number") or getattr(request.user, "phone_number", "")

        if request.user.memberships.filter(role="admin").exists():
            target_email = member_email
        else:
            target_email = request.user.email

        try:
            member = User.objects.get(email=target_email)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=404)

        try:
            req = initiate_stk(
                group=group, member=member, entry_type=entry_type,
                amount_minor=int(amount_minor), phone_number=phone,
                initiated_by=request.user,
            )
        except Exception as exc:
            import traceback
            traceback.print_exc()
            return Response({"detail": str(exc)}, status=400)

        return Response({"checkout_request_id": req.checkout_request_id, "status": req.status}, status=201)


class StkStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, checkout_id):
        try:
            req = PendingStkRequest.objects.get(checkout_request_id=checkout_id)
        except PendingStkRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=404)
        return Response({
            "status": req.status,
            "result_desc": req.result_desc,
            "mpesa_receipt": req.mpesa_receipt,
        })


logger = logging.getLogger(__name__)

class StkCallbackView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        body = request.data.get("Body", {})
        stk = body.get("stkCallback", {})
        logger.warning(f"MPESA RESULT: Code={stk.get('ResultCode')} Desc={stk.get('ResultDesc')} CheckoutID={stk.get('CheckoutRequestID')}")
        
        try:
            handle_callback(request.data)
        except Exception as e:
            logger.error(f"MPESA CALLBACK ERROR: {e}", exc_info=True)
        
        return Response({"ResultCode": 0, "ResultDesc": "Accepted"})


# ---------------------------------------------------------------------------
# Loans
# ---------------------------------------------------------------------------

class LoanListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)

        qs = Loan.objects.filter(group=group).select_related("member").prefetch_related("installments", "guarantors")

        if request.user.memberships.filter(role="admin").exists():
            if request.query_params.get("status"):
                qs = qs.filter(status=request.query_params["status"])
        else:
            guaranteed_loan_ids = LoanGuarantor.objects.filter(member=request.user).values_list("loan_id", flat=True)
            qs = qs.filter(models.Q(member=request.user) | models.Q(id__in=guaranteed_loan_ids)).distinct()

        return Response(LoanSerializer(qs, many=True).data)

    def post(self, request):
        group = _current_group()
        serializer = LoanRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            loan = request_loan(
                group=group,
                member=request.user,
                principal_minor=serializer.validated_data["principal_minor"],
                purpose=serializer.validated_data.get("purpose", ""),
                term_periods=serializer.validated_data["term_periods"],
                guarantor_emails=serializer.validated_data.get("guarantor_emails", []),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(LoanSerializer(loan).data, status=201)


class LoanEligibilityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        savings, multiplier, max_borrowable = check_loan_eligibility(group, request.user)
        return Response({
            "savings_minor": savings,
            "multiplier": multiplier,
            "max_borrowable_minor": max_borrowable,
        })


class MyGuaranteesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        guarantees = LoanGuarantor.objects.filter(
            member=request.user, status=LoanGuarantor.STATUS_PENDING
        ).select_related("loan", "loan__member")

        data = []
        for g in guarantees:
            data.append({
                "id": g.id,
                "loan_id": g.loan.id,
                "borrower_name": g.loan.member.full_name,
                "loan_amount": g.loan.principal_minor,
                "amount_guaranteed": g.amount_guaranteed_minor,
            })
        return Response(data)

    def post(self, request):
        guarantee_id = request.data.get("guarantee_id")
        action = request.data.get("action")

        try:
            guarantee = LoanGuarantor.objects.get(id=guarantee_id, member=request.user)
        except LoanGuarantor.DoesNotExist:
            return Response({"detail": "Guarantee request not found."}, status=404)

        if action == "approve":
            guarantee.status = LoanGuarantor.STATUS_APPROVED
        elif action == "reject":
            guarantee.status = LoanGuarantor.STATUS_REJECTED
        else:
            return Response({"detail": "Invalid action."}, status=400)

        guarantee.save()
        return Response({"detail": f"Guarantee {action}ed."})


class LoanApproveView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, loan_id):
        try:
            loan = Loan.objects.get(pk=loan_id, group=_current_group())
        except Loan.DoesNotExist:
            return Response({"detail": "Loan not found."}, status=404)
        try:
            loan = approve_loan(loan=loan, approver=request.user, note=request.data.get("note", ""))
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(LoanSerializer(loan).data)


class LoanRejectView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, loan_id):
        try:
            loan = Loan.objects.get(pk=loan_id, group=_current_group())
        except Loan.DoesNotExist:
            return Response({"detail": "Loan not found."}, status=404)
        try:
            loan = reject_loan(loan=loan, approver=request.user, note=request.data.get("note", ""))
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(LoanSerializer(loan).data)


class LoanDisburseView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, loan_id):
        try:
            loan = Loan.objects.get(pk=loan_id, group=_current_group())
        except Loan.DoesNotExist:
            return Response({"detail": "Loan not found."}, status=404)
        try:
            loan = disburse_loan(loan=loan, treasurer=request.user, notes=request.data.get("notes", ""))
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(LoanSerializer(loan).data)


class LoanRepaymentView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, loan_id):
        try:
            loan = Loan.objects.get(pk=loan_id, group=_current_group())
        except Loan.DoesNotExist:
            return Response({"detail": "Loan not found."}, status=404)

        serializer = RepaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            entry = record_repayment(
                loan=loan,
                amount_minor=serializer.validated_data["amount_minor"],
                method=JournalEntry.METHOD_CASH,
                treasurer=request.user,
                notes=serializer.validated_data.get("notes", ""),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        loan.refresh_from_db()
        return Response({
            "journal_entry_id": entry.id,
            "loan_status": loan.status,
            "installments": LoanInstallmentSerializer(loan.installments.all(), many=True).data,
        }, status=201)


class LoanPenaltyAccrualView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, loan_id):
        try:
            loan = Loan.objects.get(pk=loan_id, group=_current_group())
        except Loan.DoesNotExist:
            return Response({"detail": "Loan not found."}, status=404)

        serializer = PenaltyAccrualSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            entries = accrue_penalties(
                loan=loan, treasurer=request.user,
                as_of=serializer.validated_data.get("as_of"),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        loan.refresh_from_db()
        return Response({
            "entries_written": len(entries),
            "loan_status": loan.status,
            "installments": LoanInstallmentSerializer(loan.installments.all(), many=True).data,
        }, status=201)


# ---------------------------------------------------------------------------
# Approvals
# ---------------------------------------------------------------------------

class ApprovalRequestListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        requests = ApprovalRequest.objects.filter(
            group=group, status=ApprovalRequest.STATUS_PENDING
        ).select_related("requested_by", "loan")
        return Response(ApprovalRequestSerializer(requests, many=True).data)


class ApprovalRequestActionView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, request_id):
        group = _current_group()
        try:
            app_req = ApprovalRequest.objects.get(
                id=request_id, group=group, status=ApprovalRequest.STATUS_PENDING
            )
        except ApprovalRequest.DoesNotExist:
            return Response({"detail": "Approval request not found or already processed."}, status=404)

        if app_req.requested_by == request.user:
            return Response({"detail": "You cannot approve your own request."}, status=403)

        action = request.data.get("action")
        note = request.data.get("note", "")

        if action == "reject":
            app_req.status = ApprovalRequest.STATUS_REJECTED
            app_req.reviewed_by = request.user
            app_req.review_note = note
            app_req.save()
            return Response({"detail": "Request rejected."})

        elif action == "approve":
            app_req.status = ApprovalRequest.STATUS_APPROVED
            app_req.reviewed_by = request.user
            app_req.review_note = note
            app_req.save()

            if app_req.request_type == ApprovalRequest.TYPE_LOAN and app_req.loan:
                loan = app_req.loan
                original_threshold = loan.group.approval_threshold_minor
                loan.group.approval_threshold_minor = float('inf')
                loan.group.save()

                try:
                    disburse_loan(loan=loan, treasurer=request.user, notes=f"Approved via Request #{app_req.id}")
                finally:
                    loan.group.approval_threshold_minor = original_threshold
                    loan.group.save()

            return Response({"detail": "Request approved and processed."})

        return Response({"detail": "Invalid action."}, status=400)


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------

class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        qs = Notification.objects.filter(group=group).filter(
            models.Q(user=request.user) | models.Q(user__isnull=True)
        )

        data = []
        for n in qs:
            is_read = NotificationReadStatus.objects.filter(notification=n, user=request.user).exists()
            data.append({
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "type": n.notification_type,
                "created_at": n.created_at,
                "is_read": is_read,
            })
        return Response(data)


class MarkNotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, notification_id):
        try:
            notif = Notification.objects.get(id=notification_id, group=_current_group())
            NotificationReadStatus.objects.get_or_create(notification=notif, user=request.user)
            return Response({"status": "ok"})
        except Notification.DoesNotExist:
            return Response({"detail": "Notification not found"}, status=404)


class NotificationCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        title = request.data.get("title")
        message = request.data.get("message")
        n_type = request.data.get("type", "general")
        date = request.data.get("date")

        if date and n_type == "meeting":
            message = f"Scheduled for {date}. " + message

        Notification.objects.create(
            group=group, title=title, message=message, notification_type=n_type, user=None
        )
        return Response({"detail": "Sent"}, status=201)


# ---------------------------------------------------------------------------
# Mchezo
# ---------------------------------------------------------------------------

class MchezoSpinView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()

        last_selection = MchezoSelection.objects.filter(group=group).order_by("-season").first()
        current_season = last_selection.season if last_selection else 1

        all_members = [m.user for m in group.memberships.all()]
        selected_this_season = [
            s.member for s in MchezoSelection.objects.filter(group=group, season=current_season)
        ]
        eligible = [m for m in all_members if m not in selected_this_season]

        if not eligible:
            current_season += 1
            eligible = all_members

        if not eligible:
            return Response({"detail": "No members in group."}, status=400)

        winner = random.choice(eligible)
        MchezoSelection.objects.create(group=group, member=winner, season=current_season)

        return Response({
            "winner_email": winner.email,
            "winner_name": winner.full_name,
            "season": current_season,
            "remaining_members": len(eligible) - 1,
        })


class MchezoHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        history = MchezoSelection.objects.filter(group=_current_group()).order_by("-selected_at")
        data = [{
            "id": h.id,
            "member_name": h.member.full_name,
            "member_email": h.member.email,
            "season": h.season,
            "selected_at": h.selected_at,
        } for h in history]
        return Response(data)


# ---------------------------------------------------------------------------
# Investments
# ---------------------------------------------------------------------------

class InvestmentListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)

        qs = Investment.objects.filter(group=group).order_by("-created_at")
        return Response(InvestmentSerializer(qs, many=True).data)

    def post(self, request):
        group = _current_group()
        if not request.user.memberships.filter(role="admin").exists():
            return Response({"detail": "Only admins can add investments."}, status=403)

        serializer = InvestmentSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(group=group)
            return Response(serializer.data, status=201)
        return Response(serializer.errors, status=400)


class InvestmentDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def patch(self, request, investment_id):
        group = _current_group()
        try:
            inv = Investment.objects.get(id=investment_id, group=group)
        except Investment.DoesNotExist:
            return Response({"detail": "Investment not found."}, status=404)

        serializer = InvestmentSerializer(inv, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=400)


# ---------------------------------------------------------------------------
# Obligations & Compliance
# ---------------------------------------------------------------------------

class ObligationGenerateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        ob_type = request.data.get("type", "monthly")
        count, start, end = generate_obligations_for_current_period(group, ob_type)
        return Response({
            "message": f"Generated {count} obligations for {start} to {end}."
        }, status=201)


class ComplianceSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        ob_type = request.query_params.get("type", "monthly")
        summary, start, end = get_compliance_summary(group, ob_type)

        total_expected = sum(item["total_expected"] for item in summary)
        total_paid = sum(item["total_paid"] for item in summary)
        compliance_rate = (total_paid / total_expected * 100) if total_expected > 0 else 0

        return Response({
            "period_start": start,
            "period_end": end,
            "compliance_rate": round(compliance_rate, 1),
            "total_expected": total_expected,
            "total_paid": total_paid,
            "members": ObligationSummarySerializer(summary, many=True).data,
        })


class MyObligationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        today = date.today()
        start, end, due_date = get_period_dates(today, "monthly", group.contribution_due_day)

        expected_shares = group.monthly_contribution_minor
        expected_welfare = group.welfare_fee_minor
        total_expected = expected_shares + expected_welfare

        paid_qs = JournalEntry.objects.filter(
            group=group,
            member=request.user,
            status=JournalEntry.STATUS_CONFIRMED,
            created_at__date__gte=start,
            created_at__date__lte=end,
            entry_type__in=[JournalEntry.TYPE_SHARE, JournalEntry.TYPE_WELFARE],
        )

        paid_shares = paid_qs.filter(entry_type=JournalEntry.TYPE_SHARE).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0
        paid_welfare = paid_qs.filter(entry_type=JournalEntry.TYPE_WELFARE).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0
        total_paid = paid_shares + paid_welfare
        balance = total_expected - total_paid

        status_str = "Paid" if balance <= 0 else ("Partial" if total_paid > 0 else "Unpaid")

        return Response({
            "period_start": start,
            "period_end": end,
            "due_date": due_date,
            "expected_shares": expected_shares,
            "expected_welfare": expected_welfare,
            "total_expected": total_expected,
            "total_expected_display": to_display_string(total_expected),  # <-- Add
            "total_paid_display": to_display_string(total_paid),          # <-- Add
            "balance_display": to_display_string(balance),                # <-- Add
            "total_paid": total_paid,
            "balance": balance,
            "status": status_str,
        })


class MyObligationHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()

        obligations = ContributionObligation.objects.filter(
            group=group, member=request.user
        ).order_by("-period_start")

        data = []
        for obl in obligations:
            paid_qs = JournalEntry.objects.filter(
                group=group,
                member=request.user,
                status=JournalEntry.STATUS_CONFIRMED,
                created_at__date__gte=obl.period_start,
                created_at__date__lte=obl.period_end,
                entry_type__in=[JournalEntry.TYPE_SHARE, JournalEntry.TYPE_WELFARE],
            )

            paid_shares = paid_qs.filter(entry_type=JournalEntry.TYPE_SHARE).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0
            paid_welfare = paid_qs.filter(entry_type=JournalEntry.TYPE_WELFARE).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0

            total_expected = obl.expected_shares_minor + obl.expected_welfare_minor
            total_paid = paid_shares + paid_welfare
            balance = total_expected - total_paid

            if balance <= 0:
                status_str = "Paid"
            elif total_paid > 0:
                status_str = "Partial"
            else:
                status_str = "Unpaid"

            last_day = calendar.monthrange(obl.period_start.year, obl.period_start.month)[1]
            actual_due_day = min(group.contribution_due_day, last_day)
            due_date = obl.period_start.replace(day=actual_due_day)

            data.append({
                "id": obl.id,
                "period": f"{obl.period_start.strftime('%B %Y')}",
                "due_date": due_date.strftime('%Y-%m-%d'),
                "obligation_type": obl.obligation_type,
                "total_expected": total_expected,
                "total_paid": total_paid,
                "balance": balance,
                "status": status_str,
            })

        return Response(data)


# ---------------------------------------------------------------------------
# Reconciliation
# ---------------------------------------------------------------------------

class UnmatchedMpesaView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        unmatched = MpesaTransaction.objects.filter(
            group=group, status=MpesaTransaction.STATUS_UNMATCHED
        ).order_by("-transaction_date")

        data = [{
            "id": tx.id,
            "receipt": tx.receipt_number,
            "amount": tx.amount_minor,
            "phone": tx.phone_number,
            "date": tx.transaction_date,
        } for tx in unmatched]

        return Response(data)


class ManualMatchView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        tx_id = request.data.get("transaction_id")
        member_email = request.data.get("member_email")
        entry_type = request.data.get("entry_type", JournalEntry.TYPE_SHARE)

        try:
            tx = MpesaTransaction.objects.get(id=tx_id, group=group, status=MpesaTransaction.STATUS_UNMATCHED)
            member = User.objects.get(email=member_email)
        except (MpesaTransaction.DoesNotExist, User.DoesNotExist):
            return Response({"detail": "Transaction or Member not found."}, status=404)

        entry = write_entry(
            group=group,
            member=member,
            entry_type=entry_type,
            amount_minor=tx.amount_minor,
            method=JournalEntry.METHOD_STK,
            status=JournalEntry.STATUS_CONFIRMED,
            mpesa_receipt=tx.receipt_number,
            reference=f"Manual Match {tx.receipt_number}",
            created_by=request.user,
        )

        tx.status = MpesaTransaction.STATUS_MATCHED
        tx.matched_journal_entry = entry
        tx.save()

        return Response({"detail": "Payment matched successfully."}, status=200)


# ---------------------------------------------------------------------------
# Meetings
# ---------------------------------------------------------------------------

class MeetingListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        meetings = Meeting.objects.filter(group=group).select_related("created_by").prefetch_related("attendances")
        return Response(MeetingSerializer(meetings, many=True).data)

    def post(self, request):
        group = _current_group()
        if not request.user.memberships.filter(role="admin").exists():
            return Response({"detail": "Admin only."}, status=403)

        title = request.data.get("title")
        date = request.data.get("date")
        venue = request.data.get("venue", "")
        agenda = request.data.get("agenda", "")

        meeting = Meeting.objects.create(
            group=group, title=title, date=date, venue=venue, agenda=agenda, created_by=request.user
        )

        memberships = Membership.objects.filter(group=group).select_related("user")
        attendances = [Attendance(meeting=meeting, member=m.user, status=Attendance.STATUS_PRESENT) for m in memberships]
        Attendance.objects.bulk_create(attendances)

        return Response(MeetingSerializer(meeting).data, status=201)


class AttendanceUpdateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def patch(self, request, meeting_id):
        group = _current_group()
        try:
            meeting = Meeting.objects.get(pk=meeting_id, group=group)
        except Meeting.DoesNotExist:
            return Response({"detail": "Meeting not found."}, status=404)

        updates = request.data.get("updates", [])
        for update in updates:
            try:
                att = Attendance.objects.get(pk=update["id"], meeting=meeting)
                att.status = update.get("status", att.status)
                att.notes = update.get("notes", att.notes)
                att.save()
            except Attendance.DoesNotExist:
                continue

        return Response(MeetingSerializer(meeting).data)


# ---------------------------------------------------------------------------
# Voting
# ---------------------------------------------------------------------------

class VoteListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        votes = Vote.objects.filter(group=group).prefetch_related("options", "cast_votes")
        return Response(VoteSerializer(votes, many=True, context={"request": request}).data)

    def post(self, request):
        group = _current_group()
        if not request.user.memberships.filter(role="admin").exists():
            return Response({"detail": "Admin only."}, status=403)

        title = request.data.get("title")
        description = request.data.get("description")
        deadline_str = request.data.get("deadline")
        options_data = request.data.get("options", [])

        if not options_data or len(options_data) < 2:
            return Response({"detail": "At least two options are required."}, status=400)

        vote = Vote.objects.create(
            group=group, title=title, description=description,
            deadline=deadline_str, created_by=request.user,
        )

        for opt_text in options_data:
            if opt_text.strip():
                VoteOption.objects.create(vote=vote, text=opt_text.strip())

        return Response(VoteSerializer(vote, context={"request": request}).data, status=201)


class CastVoteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, vote_id):
        group = _current_group()
        try:
            vote = Vote.objects.get(id=vote_id, group=group)
        except Vote.DoesNotExist:
            return Response({"detail": "Vote not found."}, status=404)

        if vote.status != Vote.STATUS_OPEN:
            return Response({"detail": "This vote is already closed."}, status=400)
        if timezone.now() > vote.deadline:
            return Response({"detail": "The voting deadline has passed."}, status=400)

        option_id = request.data.get("option_id")
        try:
            option = VoteOption.objects.get(id=option_id, vote=vote)
        except VoteOption.DoesNotExist:
            return Response({"detail": "Invalid option."}, status=404)

        CastVote.objects.get_or_create(vote=vote, member=request.user, defaults={"option": option})

        return Response({"detail": "Vote cast successfully."})


class CloseVoteView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, vote_id):
        group = _current_group()
        try:
            vote = Vote.objects.get(id=vote_id, group=group)
            vote.status = Vote.STATUS_CLOSED
            vote.save()
            return Response({"detail": "Vote closed."})
        except Vote.DoesNotExist:
            return Response({"detail": "Vote not found."}, status=404)


# ---------------------------------------------------------------------------
# Disputes
# ---------------------------------------------------------------------------

class DisputeListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if request.user.memberships.filter(role="admin").exists():
            disputes = Dispute.objects.filter(group=group).select_related("member")
        else:
            disputes = Dispute.objects.filter(group=group, member=request.user)

        return Response(DisputeSerializer(disputes, many=True).data)

    def post(self, request):
        group = _current_group()
        subject = request.data.get("subject")
        description = request.data.get("description")

        dispute = Dispute.objects.create(
            group=group, member=request.user, subject=subject, description=description
        )
        return Response(DisputeSerializer(dispute).data, status=201)


class DisputeResolveView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def patch(self, request, dispute_id):
        group = _current_group()
        try:
            dispute = Dispute.objects.get(id=dispute_id, group=group)
        except Dispute.DoesNotExist:
            return Response({"detail": "Dispute not found."}, status=404)

        new_status = request.data.get("status")
        admin_response = request.data.get("admin_response", "")

        if new_status:
            dispute.status = new_status
        if admin_response:
            dispute.admin_response = admin_response

        dispute.save()
        return Response(DisputeSerializer(dispute).data)


# ---------------------------------------------------------------------------
# Budgets & Expenses
# ---------------------------------------------------------------------------

class BudgetListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        month_str = request.query_params.get("month")
        if month_str:
            month_date = parse_date(month_str)
            budgets = Budget.objects.filter(group=group, month=month_date)
        else:
            budgets = Budget.objects.filter(group=group)
        return Response(BudgetSerializer(budgets, many=True).data)

    def post(self, request):
        group = _current_group()
        if not request.user.memberships.filter(role="admin").exists():
            return Response({"detail": "Admin only."}, status=403)

        serializer = BudgetSerializer(data=request.data)
        if serializer.is_valid():
            month_date = serializer.validated_data["month"].replace(day=1)
            serializer.save(group=group, month=month_date)
            return Response(serializer.data, status=201)
        return Response(serializer.errors, status=400)


class ExpenseListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        expenses = Expense.objects.filter(group=group).select_related("recorded_by")
        return Response(ExpenseSerializer(expenses, many=True).data)

    def post(self, request):
        group = _current_group()
        if not request.user.memberships.filter(role="admin").exists():
            return Response({"detail": "Admin only."}, status=403)

        serializer = ExpenseSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(group=group, recorded_by=request.user)
            return Response(serializer.data, status=201)
        return Response(serializer.errors, status=400)


class BudgetSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        month_str = request.query_params.get("month")
        if not month_str:
            month_date = date.today().replace(day=1)
        else:
            month_date = parse_date(month_str).replace(day=1)

        budgets = Budget.objects.filter(group=group, month=month_date)

        summary = []
        for b in budgets:
            next_month = month_date.replace(day=28) + timedelta(days=4)
            next_month = next_month.replace(day=1)
            actual = Expense.objects.filter(
                group=group,
                category=b.category,
                date_incurred__gte=month_date,
                date_incurred__lt=next_month,
            ).aggregate(total=Sum("amount_minor"))["total"] or 0

            variance = b.planned_amount_minor - actual

            summary.append({
                "id": b.id,
                "category": b.category,
                "planned": b.planned_amount_minor,
                "actual": actual,
                "variance": variance,
            })

        return Response({"month": month_date, "summary": summary})


# ---------------------------------------------------------------------------
# Analytics & Flags
# ---------------------------------------------------------------------------

class FinancialHealthView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        data = calculate_financial_health(group)
        return Response(data)


class FlagListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        flags = Flag.objects.filter(group=group, status=Flag.STATUS_OPEN).select_related("related_member")
        return Response(FlagSerializer(flags, many=True).data)


class FlagResolveView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request, flag_id):
        try:
            flag = Flag.objects.get(id=flag_id, group=_current_group(), status=Flag.STATUS_OPEN)
        except Flag.DoesNotExist:
            return Response({"detail": "Flag not found."}, status=404)

        action = request.data.get("action")
        flag.status = action
        flag.reviewed_by = request.user
        flag.save()
        return Response({"detail": f"Flag marked as {action}."})

class MpesaConfigCheckView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        from django.conf import settings
        return Response({
            "environment": settings.MPESA_ENVIRONMENT,
            "shortcode": settings.MPESA_SHORTCODE,
            "express_shortcode": getattr(settings, "MPESA_EXPRESS_SHORTCODE", None),
            "callback_url": settings.MPESA_CALLBACK_URL,
            "consumer_key_prefix": settings.MPESA_CONSUMER_KEY[:8] + "..." if settings.MPESA_CONSUMER_KEY else "MISSING",
            "passkey_set": bool(settings.MPESA_PASSKEY),
        })