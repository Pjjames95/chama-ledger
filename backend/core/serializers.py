from rest_framework import serializers
from .models import Group, Investment, Membership, SettingsAuditLog
from .money import to_display_string
from .models import JournalEntry
from django.contrib.auth import get_user_model
from .models import Loan, LoanInstallment, Notification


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
        fields = ("id", "group", "user", "user_email", "user_full_name", "role", "joined_at")
        read_only_fields = ("user", "joined_at")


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


class LoanSerializer(serializers.ModelSerializer):
    member_email = serializers.CharField(source="member.email", read_only=True)
    member_full_name = serializers.CharField(source="member.full_name", read_only=True)
    principal_display = serializers.SerializerMethodField()
    installments = LoanInstallmentSerializer(many=True, read_only=True)
    decided_by_email = serializers.CharField(source="decided_by.email", read_only=True, default=None)

    class Meta:
        model = Loan
        fields = (
            "id", "member_email", "member_full_name",
            "principal_minor", "principal_display", "purpose", "term_periods",
            "interest_rate", "interest_type", "repayment_frequency", "penalty_rate",
            "status", "requested_at", "decided_at", "disbursed_at", "closed_at",
            "decision_note", "decided_by_email", "installments",
        )

    def get_principal_display(self, obj):
        return to_display_string(obj.principal_minor)


class LoanRequestSerializer(serializers.Serializer):
    principal_minor = serializers.IntegerField(min_value=1)
    purpose = serializers.CharField(required=False, allow_blank=True, max_length=200)
    term_periods = serializers.IntegerField(min_value=1, max_value=60)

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
    amount_invested_display = serializers.SerializerMethodField()

    class Meta:
        model = Investment
        fields = ("id", "title", "description", "amount_invested_minor", "amount_invested_display", "image", "created_at")

    def get_amount_invested_display(self, obj):
        return to_display_string(obj.amount_invested_minor)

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