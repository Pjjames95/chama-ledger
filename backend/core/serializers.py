from rest_framework import serializers
from .models import ( Flag, Group, Investment, Meeting, Membership, SettingsAuditLog, Attendance, Loan, LoanInstallment, Notification, LoanGuarantor, JournalEntry, 
Vote, VoteOption, Dispute, Budget, Expense, ApprovalRequest)
from .money import to_display_string
from django.contrib.auth import get_user_model


class GroupSerializer(serializers.ModelSerializer):
    monthly_contribution_display = serializers.SerializerMethodField()
    welfare_fee_display = serializers.SerializerMethodField()
    fine_amount_display = serializers.SerializerMethodField()

    class Meta:
        model = Group
        fields = (
            "id",
            "name",
            "monthly_contribution_minor",
            "monthly_contribution_display",
            "contribution_due_day",
            "welfare_fee_minor",
            "welfare_fee_display",
            "fine_amount_minor",
            "fine_amount_display",
            "loan_interest_rate",
            "loan_interest_type",
            "penalty_rate",
            "repayment_frequency",
            "created_at",
            "updated_at",
        )

    def get_monthly_contribution_display(self, obj):
        return to_display_string(obj.monthly_contribution_minor)

    def get_welfare_fee_display(self, obj):
        return to_display_string(obj.welfare_fee_minor)

    def get_fine_amount_display(self, obj):
        return to_display_string(obj.fine_amount_minor)
    
    


class MembershipSerializer(serializers.ModelSerializer):
    user_email = serializers.CharField(source="user.email", read_only=True)
    user_full_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Membership
        fields = ("id", "group", "user", "user_email", "user_full_name", "role", "status", "joined_at")
        read_only_fields = ("user", "joined_at")


class DisputeSerializer(serializers.ModelSerializer):
    member_email = serializers.CharField(source="member.email", read_only=True)
    member_name = serializers.CharField(source="member.full_name", read_only=True)

    class Meta:
        model = Dispute
        fields = (
            "id", "member_email", "member_name", "subject", 
            "description", "status", "admin_response", "created_at"
        )


class SettingsAuditLogSerializer(serializers.ModelSerializer):
    changed_by_email = serializers.CharField(source="changed_by.email", read_only=True)

    class Meta:
        model = SettingsAuditLog
        fields = ("id", "field_name", "old_value", "new_value", "changed_by_email", "changed_at")


class JournalEntrySerializer(serializers.ModelSerializer):
    member_email = serializers.CharField(source="member.email", read_only=True, default=None)
    created_by_email = serializers.CharField(source="created_by.email", read_only=True)
    amount_display = serializers.SerializerMethodField()

    class Meta:
        model = JournalEntry
        fields = (
            "id", "entry_type", "amount_minor", "amount_display",
            "method", "status", "mpesa_receipt", "reference", "notes",
            "member_email", "created_by_email", "created_at",
            "reversal_of",
        )

    def get_amount_display(self, obj):
        return to_display_string(obj.amount_minor) 



User = get_user_model()


class CashContributionSerializer(serializers.Serializer):
    """
    Validates the shape of a cash contribution request. The actual journal write
    happens in services; this serializer is a *validator*, not a model serializer.
    """
    member_email = serializers.EmailField()
    entry_type = serializers.ChoiceField(
        choices=[
            JournalEntry.TYPE_SHARE,
            JournalEntry.TYPE_WELFARE,
            JournalEntry.TYPE_FINE,
            JournalEntry.TYPE_MCHECO,
        ]
    )
    amount_minor = serializers.IntegerField(min_value=1)
    reference = serializers.CharField(required=False, allow_blank=True, max_length=120)
    notes = serializers.CharField(required=False, allow_blank=True)

    def validate_member_email(self, value):
        if not User.objects.filter(email=value).exists():
            raise serializers.ValidationError("Member with this email does not exist.")
        return value


class ContributionRowSerializer(serializers.ModelSerializer):
    """Shape returned to the frontend for one contribution row."""
    member_email = serializers.CharField(source="member.email", read_only=True, default=None)
    member_full_name = serializers.CharField(source="member.full_name", read_only=True, default=None)
    created_by_email = serializers.CharField(source="created_by.email", read_only=True)
    amount_display = serializers.SerializerMethodField()
    reversed_by = serializers.SerializerMethodField()

    class Meta:
        model = JournalEntry
        fields = (
            "id", "entry_type", "amount_minor", "amount_display",
            "method", "status", "receipt_number", "reference", "notes",
            "member_email", "member_full_name",
            "created_by_email", "created_at",
            "reversal_of", "reversed_by",
        )

    def get_amount_display(self, obj):
        return to_display_string(obj.amount_minor)

    def get_reversed_by(self, obj):
        reversal = obj.reversals.first()
        return reversal.id if reversal else None


class LoanInstallmentSerializer(serializers.ModelSerializer):
    principal_due_display = serializers.SerializerMethodField()
    interest_due_display = serializers.SerializerMethodField()
    penalty_accrued_display = serializers.SerializerMethodField()

    class Meta:
        model = LoanInstallment
        fields = (
            "id", "sequence", "due_date",
            "principal_due_minor", "interest_due_minor", "penalty_accrued_minor",
            "principal_paid_minor", "interest_paid_minor", "penalty_paid_minor",
            "principal_due_display", "interest_due_display", "penalty_accrued_display",
        )

    def get_principal_due_display(self, obj): return to_display_string(obj.principal_due_minor)
    def get_interest_due_display(self, obj): return to_display_string(obj.interest_due_minor)
    def get_penalty_accrued_display(self, obj): return to_display_string(obj.penalty_accrued_minor)


class LoanGuarantorSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.full_name", read_only=True)
    member_email = serializers.CharField(source="member.email", read_only=True)

    class Meta:
        model = LoanGuarantor
        fields = ("id", "member_name", "member_email", "amount_guaranteed_minor", "status")

class LoanSerializer(serializers.ModelSerializer):
    member_email = serializers.CharField(source="member.email", read_only=True)
    member_full_name = serializers.CharField(source="member.full_name", read_only=True)
    principal_display = serializers.SerializerMethodField()
    installments = LoanInstallmentSerializer(many=True, read_only=True)
    guarantors = LoanGuarantorSerializer(many=True, read_only=True) # <-- NEW
    decided_by_email = serializers.CharField(source="decided_by.email", read_only=True, default=None)

    class Meta:
        model = Loan
        fields = (
            "id", "member_email", "member_full_name",
            "principal_minor", "principal_display", "purpose", "term_periods",
            "interest_rate", "interest_type", "repayment_frequency", "penalty_rate",
            "status", "requested_at", "decided_at", "disbursed_at", "closed_at",
            "decision_note", "decided_by_email", "installments", "guarantors",
        )

    def get_principal_display(self, obj):
        return to_display_string(obj.principal_minor)

class LoanRequestSerializer(serializers.Serializer):
    principal_minor = serializers.IntegerField(min_value=1)
    purpose = serializers.CharField(required=False, allow_blank=True, max_length=200)
    term_periods = serializers.IntegerField(min_value=1, max_value=60)
    guarantor_emails = serializers.ListField(
        child=serializers.EmailField(), required=False, default=list
    )

class RepaymentSerializer(serializers.Serializer):
    amount_minor = serializers.IntegerField(min_value=1)
    notes = serializers.CharField(required=False, allow_blank=True)


class PenaltyAccrualSerializer(serializers.Serializer):
    as_of = serializers.DateField(required=False)

class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ("id", "title", "message", "notification_type", "is_read", "created_at")

class InvestmentSerializer(serializers.ModelSerializer):
    purchase_price_display = serializers.SerializerMethodField()
    current_value_display = serializers.SerializerMethodField()
    net_income_display = serializers.SerializerMethodField()
    roi_percent = serializers.ReadOnlyField()

    class Meta:
        model = Investment
        fields = (
            "id", "title", "description", "image",
            "purchase_price_minor", "purchase_price_display",
            "current_value_minor", "current_value_display",
            "total_income_minor", "total_expenses_minor", "net_income_minor", "net_income_display",
            "roi_percent", "acquired_date", "created_at",
        )

    def get_purchase_price_display(self, obj):
        return to_display_string(obj.purchase_price_minor)

    def get_current_value_display(self, obj):
        return to_display_string(obj.current_value_minor)

    def get_net_income_display(self, obj):
        return to_display_string(obj.net_income_minor)
        

class ObligationSummarySerializer(serializers.Serializer):
    member_email = serializers.EmailField()
    member_name = serializers.CharField()
    expected_shares = serializers.IntegerField()
    expected_welfare = serializers.IntegerField()
    total_expected = serializers.IntegerField()
    paid_shares = serializers.IntegerField()
    paid_welfare = serializers.IntegerField()
    total_paid = serializers.IntegerField()
    balance = serializers.IntegerField()
    status = serializers.CharField()

class AttendanceSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.full_name", read_only=True)
    member_email = serializers.CharField(source="member.email", read_only=True)

    class Meta:
        model = Attendance
        fields = ("id", "member_name", "member_email", "status", "notes")

class MeetingSerializer(serializers.ModelSerializer):
    created_by_email = serializers.CharField(source="created_by.email", read_only=True)
    attendances = AttendanceSerializer(many=True, read_only=True)

    class Meta:
        model = Meeting
        fields = ("id", "title", "date", "venue", "agenda", "created_by_email", "created_at", "attendances")


class VoteOptionSerializer(serializers.ModelSerializer):
    vote_count = serializers.SerializerMethodField()

    class Meta:
        model = VoteOption
        fields = ("id", "text", "vote_count")

    def get_vote_count(self, obj):
        return obj.cast_votes.count()


class VoteSerializer(serializers.ModelSerializer):
    options = VoteOptionSerializer(many=True, read_only=True)
    created_by_email = serializers.CharField(source="created_by.email", read_only=True)
    total_votes = serializers.IntegerField(read_only=True)
    has_voted = serializers.SerializerMethodField()
    my_vote_id = serializers.SerializerMethodField()

    class Meta:
        model = Vote
        fields = (
            "id", "title", "description", "status", "deadline",
            "created_by_email", "created_at", "options", "total_votes",
            "has_voted", "my_vote_id"
        )

    def get_has_voted(self, obj):
        user = self.context.get('request').user
        if not user or not user.is_authenticated:
            return False
        return obj.cast_votes.filter(member=user).exists()

    def get_my_vote_id(self, obj):
        user = self.context.get('request').user
        if not user or not user.is_authenticated:
            return None
        cast_vote = obj.cast_votes.filter(member=user).first()
        return cast_vote.option.id if cast_vote else None

class BudgetSerializer(serializers.ModelSerializer):
    planned_display = serializers.SerializerMethodField()

    class Meta:
        model = Budget
        fields = ("id", "category", "planned_amount_minor", "planned_display", "month")

    def get_planned_display(self, obj):
        return to_display_string(obj.planned_amount_minor)


class ExpenseSerializer(serializers.ModelSerializer):
    amount_display = serializers.SerializerMethodField()
    recorded_by_email = serializers.CharField(source="recorded_by.email", read_only=True)

    class Meta:
        model = Expense
        fields = ("id", "category", "description", "amount_minor", "amount_display", "date_incurred", "recorded_by_email")

    def get_amount_display(self, obj):
        return to_display_string(obj.amount_minor)

class ApprovalRequestSerializer(serializers.ModelSerializer):
    requested_by_email = serializers.CharField(source="requested_by.email", read_only=True)
    amount_display = serializers.SerializerMethodField()

    class Meta:
        model = ApprovalRequest
        fields = (
            "id", "request_type", "amount_minor", "amount_display",
            "description", "requested_by_email", "status", "created_at"
        )

    def get_amount_display(self, obj):
        return to_display_string(obj.amount_minor)
class FlagSerializer(serializers.ModelSerializer):
    related_member_email = serializers.CharField(source="related_member.email", read_only=True)
    flag_type_display = serializers.CharField(source="get_flag_type_display", read_only=True)

    class Meta:
        model = Flag
        fields = ("id", "flag_type", "flag_type_display", "description", "related_member_email", "status", "created_at")