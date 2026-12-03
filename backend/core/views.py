from datetime import date

from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status
from django.contrib.auth import get_user_model
from django.utils.dateparse import parse_date
from django.db.models import Q, Sum
from django.db import models
import random
from rest_framework.decorators import api_view, permission_classes
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser

from .models import (
    Group, Investment, Membership, NotificationReadStatus, SettingsAuditLog, JournalEntry, PendingStkRequest, Loan, LoanInstallment, MchezoSelection, Notification, NotificationReadStatus, ContributionObligation, MpesaTransaction
)
from .permissions import IsGroupAdmin, IsAdminOnly
from .serializers import (
    GroupSerializer, InvestmentSerializer, MembershipSerializer, SettingsAuditLogSerializer,
    JournalEntrySerializer, CashContributionSerializer, ContributionRowSerializer, LoanSerializer, LoanRequestSerializer, LoanInstallmentSerializer,
    RepaymentSerializer, PenaltyAccrualSerializer, LoanInstallmentSerializer, NotificationSerializer, ObligationSummarySerializer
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
from .obligations import generate_obligations_for_current_period, get_compliance_summary, get_period_dates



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
        
        # Privacy check: If not admin, only show their own journal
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


# ---------------------------------------------------------------------------
# Contributions
# ---------------------------------------------------------------------------

class ContributionListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        qs = JournalEntry.objects.filter(group=group).select_related("member", "created_by").order_by("-created_at")

        # If the user is NOT an admin, restrict to their own entries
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

class AdminRegisterMemberView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]
    def post(self, request):
        group = _current_group()
        email = request.data.get("email")
        phone = request.data.get("phone_number")
        name = request.data.get("full_name")
        
        if User.objects.filter(email=email).exists():
            return Response({"detail": "Email exists"}, status=400)
            
        import random, string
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

class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        qs = Notification.objects.filter(group=group).filter(models.Q(user=request.user) | models.Q(user__isnull=True))
        
        data = []
        for n in qs:
            # Check if this specific user has read it
            is_read = NotificationReadStatus.objects.filter(notification=n, user=request.user).exists()
            data.append({
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "type": n.notification_type,
                "created_at": n.created_at,
                "is_read": is_read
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
            return Response({"detail": "Not found"}, status=404)


class NotificationCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        title = request.data.get("title")
        message = request.data.get("message")
        n_type = request.data.get("type", "general") # Frontend sends 'type'
        date = request.data.get("date")
        
        if date and n_type == "meeting":
            message = f"Scheduled for {date}. " + message
            
        Notification.objects.create(
            group=group,
            title=title,
            message=message,
            notification_type=n_type,
            user=None # Broadcast to all
        )
        return Response({"detail": "Sent"}, status=201)

class MchezoSpinView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def post(self, request):
        group = _current_group()
        
        # 1. Find the current season
        last_selection = MchezoSelection.objects.filter(group=group).order_by("-season").first()
        current_season = last_selection.season if last_selection else 1
        
        # 2. Get all members
        all_members = [m.user for m in group.memberships.all()]
        
        # 3. Get members already selected this season
        selected_this_season = [s.member for s in MchezoSelection.objects.filter(group=group, season=current_season)]
        
        # 4. Determine eligible members
        eligible = [m for m in all_members if m not in selected_this_season]
        
        # 5. If everyone has won, start a new season
        if not eligible:
            current_season += 1
            eligible = all_members
            
        if not eligible:
            return Response({"detail": "No members in group."}, status=400)
            
        # 6. Spin (select random)
        winner = random.choice(eligible)
        MchezoSelection.objects.create(group=group, member=winner, season=current_season)
        
        return Response({
            "winner_email": winner.email,
            "winner_name": winner.full_name,
            "season": current_season,
            "remaining_members": len(eligible) - 1
        })

class MarkNotificationReadView(APIView):
    permission_classes = [IsAuthenticated]
    def post(self, request, notification_id):
        try:
            notif = Notification.objects.get(id=notification_id, group=_current_group())
            NotificationReadStatus.objects.get_or_create(
                notification=notif, 
                user=request.user
            )
            return Response({"status": "ok"})
        except Notification.DoesNotExist:
            return Response({"detail": "Notification not found"}, status=404)
        except Exception as e:
            return Response({"detail": str(e)}, status=400)

class MchezoHistoryView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request):
        history = MchezoSelection.objects.filter(group=_current_group()).order_by("-selected_at")
        data = [{
            "id": h.id,
            "member_name": h.member.full_name,
            "member_email": h.member.email,
            "season": h.season,
            "selected_at": h.selected_at
        } for h in history]
        return Response(data)

class UpdateProfileView(APIView):
    permission_classes = [IsAuthenticated]
    def patch(self, request):
        user = request.user
        user.full_name = request.data.get("full_name", user.full_name)
        user.phone_number = request.data.get("phone_number", user.phone_number)
        user.save()
        return Response({"email": user.email, "full_name": user.full_name, "phone_number": user.phone_number})
    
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
        
        # Ensure only admins can create investments
        if not request.user.memberships.filter(role="admin").exists():
            return Response({"detail": "Only admins can add investments."}, status=403)
            
        serializer = InvestmentSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(group=group)
            return Response(serializer.data, status=201)
        return Response(serializer.errors, status=400)
    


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
        
        # Calculate group totals
        total_expected = sum(item["total_expected"] for item in summary)
        total_paid = sum(item["total_paid"] for item in summary)
        compliance_rate = (total_paid / total_expected * 100) if total_expected > 0 else 0

        return Response({
            "period_start": start,
            "period_end": end,
            "compliance_rate": round(compliance_rate, 1),
            "total_expected": total_expected,
            "total_paid": total_paid,
            "members": ObligationSummarySerializer(summary, many=True).data
        })

class MyObligationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        group = _current_group()
        today = date.today()
        
        # Pass the admin's due_day setting into the period calculator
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
            "due_date": due_date, # NEW
            "expected_shares": expected_shares,
            "expected_welfare": expected_welfare,
            "total_expected": total_expected,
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
                entry_type__in=[JournalEntry.TYPE_SHARE, JournalEntry.TYPE_WELFARE]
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

            # Get due date for this specific period
            import calendar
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
    

class UnmatchedMpesaView(APIView):
    permission_classes = [IsAuthenticated, IsAdminOnly]

    def get(self, request):
        group = _current_group()
        # Find M-Pesa transactions that haven't been linked to a Journal Entry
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

        # Write the journal entry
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

        # Link them
        tx.status = MpesaTransaction.STATUS_MATCHED
        tx.matched_journal_entry = entry
        tx.save()

        return Response({"detail": "Payment matched successfully."}, status=200)