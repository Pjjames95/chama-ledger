from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status
from django.contrib.auth import get_user_model
from django.utils.dateparse import parse_date
from django.db import models

from .models import (
    Group, Membership, SettingsAuditLog, JournalEntry, PendingStkRequest, Loan, LoanInstallment 
)
from .permissions import IsGroupAdmin, IsAdminOnly
from .serializers import (
    GroupSerializer, MembershipSerializer, SettingsAuditLogSerializer,
    JournalEntrySerializer, CashContributionSerializer, ContributionRowSerializer, LoanSerializer, LoanRequestSerializer, LoanInstallmentSerializer,
    RepaymentSerializer, PenaltyAccrualSerializer, LoanInstallmentSerializer
)
from .services import record_settings_changes
from .balances import member_balance_minor, member_savings_minor, group_totals
from .journal import write_entry
from .contributions import record_cash_contribution, void_contribution
from .mpesa import initiate_stk, handle_callback
from .loans import request_loan, approve_loan, reject_loan, disburse_loan
from .repayments import record_repayment, accrue_penalties
from .statements import member_statement_csv, group_statement_csv
from .balances import member_savings_minor
from .settlement import settle_member_exit



User = get_user_model()


class HealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"status": "ok", "service": "chama-ledger"})


def _current_group():
    return Group.objects.first()


def _current_membership(user):
    if not user.is_authenticated:
        return None
    return user.memberships.select_related("group").first()


# ---------------------------------------------------------------------------
# Group & settings
# ---------------------------------------------------------------------------

class GroupView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        membership = _current_membership(request.user)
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


class MembershipListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        memberships = Membership.objects.select_related("user", "group").all()
        return Response(MembershipSerializer(memberships, many=True).data)


class SettingsAuditView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        logs = SettingsAuditLog.objects.select_related("changed_by").all()[:50]
        return Response(SettingsAuditLogSerializer(logs, many=True).data)


# ---------------------------------------------------------------------------
# Journal & balances
# ---------------------------------------------------------------------------

class JournalListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        qs = JournalEntry.objects.filter(group=group).select_related("member", "created_by")
        if request.query_params.get("member"):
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


# ---------------------------------------------------------------------------
# Contributions
# ---------------------------------------------------------------------------

class ContributionListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)

        qs = JournalEntry.objects.filter(
            group=group,
            entry_type__in=[
                JournalEntry.TYPE_SHARE,
                JournalEntry.TYPE_WELFARE,
                JournalEntry.TYPE_FINE,
                JournalEntry.TYPE_MCHECO,
            ],
        ).select_related("member", "created_by").order_by("-created_at", "-id")

        if request.query_params.get("member"):
            qs = qs.filter(member__email=request.query_params["member"])
        if request.query_params.get("type"):
            qs = qs.filter(entry_type=request.query_params["type"])
        if request.query_params.get("from"):
            qs = qs.filter(created_at__date__gte=parse_date(request.query_params["from"]))
        if request.query_params.get("to"):
            qs = qs.filter(created_at__date__lte=parse_date(request.query_params["to"]))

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

        return Response(
            {"checkout_request_id": req.checkout_request_id, "status": req.status},
            status=201,
        )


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


class StkCallbackView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        try:
            handle_callback(request.data)
        except Exception:
            import traceback
            traceback.print_exc()
        # Always ack Safaricom with 200 — it retries otherwise.
        return Response({"ResultCode": 0, "ResultDesc": "Accepted"})


class LoanListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        if not group:
            return Response({"detail": "No group configured."}, status=404)
        qs = Loan.objects.filter(group=group).select_related("member").prefetch_related("installments")
        if request.user.memberships.filter(role="admin").exists():
            # admin sees all; optional status filter
            if request.query_params.get("status"):
                qs = qs.filter(status=request.query_params["status"])
        else:
            qs = qs.filter(member=request.user)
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
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(LoanSerializer(loan).data, status=201)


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


from django.utils.dateparse import parse_date
from .statements import member_statement_csv, group_statement_csv
from .settlement import settle_member_exit
from .models import Membership
from .balances import member_savings_minor
from .models import Loan


class MemberStatementView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, member_email):
        group = _current_group()
        # Members can only download their own statement; admins any.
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


class MemberSummaryView(APIView):
    """Admin-only: one row per member with savings, active-loan count, pending-loan count."""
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
                "savings_minor": member_savings_minor(group, user),
                "active_loans": active_loans,
                "pending_loan_requests": pending,
            })
        return Response(out)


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
    """Member-facing: next unpaid installment across their active loan."""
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