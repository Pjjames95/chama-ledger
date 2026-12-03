from django.db import models

# Create your models here.from django.db import models
from django.conf import settings


class Group(models.Model):
    INTEREST_TYPE_CHOICES = [
        ("flat", "Flat rate per month"),
        ("reducing", "Reducing balance"),
    ]
    FREQUENCY_CHOICES = [
        ("monthly", "Monthly"),
        ("weekly", "Weekly"),
    ]

    name = models.CharField(max_length=120)
    monthly_contribution_minor = models.BigIntegerField(default=0)   # KES cents
    welfare_fee_minor = models.BigIntegerField(default=0)            # KES cents
    fine_amount_minor = models.BigIntegerField(default=0)            # default fine per breach
    loan_interest_rate = models.DecimalField(max_digits=5, decimal_places=2, default=10.00)  # percent
    loan_interest_type = models.CharField(
        max_length=10, choices=INTEREST_TYPE_CHOICES, default="reducing"
    )
    penalty_rate = models.DecimalField(max_digits=5, decimal_places=2, default=5.00)  # percent of overdue
    repayment_frequency = models.CharField(
        max_length=10, choices=FREQUENCY_CHOICES, default="monthly"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    contribution_due_day = models.PositiveIntegerField(default=5, help_text="Day of the month obligations are due")

    def __str__(self):
        return self.name


class Membership(models.Model):
    ROLE_ADMIN = "admin"
    ROLE_MEMBER = "member"
    ROLE_CHOICES = [
        (ROLE_ADMIN, "Admin / Treasurer"),
        (ROLE_MEMBER, "Member"),
    ]

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships"
    )
    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default=ROLE_MEMBER)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("group", "user")

    def __str__(self):
        return f"{self.user.email} @ {self.group.name} ({self.role})"


class SettingsAuditLog(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="settings_logs")
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True
    )
    changed_at = models.DateTimeField(auto_now_add=True)
    field_name = models.CharField(max_length=64)
    old_value = models.CharField(max_length=255, blank=True)
    new_value = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-changed_at"]

    def __str__(self):
        return f"{self.field_name}: {self.old_value} → {self.new_value}"
    

class JournalEntry(models.Model):
    """
    Append-only ledger. Financial rows are immutable after creation.
    Corrections are performed by creating a REVERSAL entry.
    No UPDATE, no DELETE.
    """

    TYPE_SHARE = "share"
    TYPE_WELFARE = "welfare"
    TYPE_FINE = "fine"
    TYPE_MCHECO = "mchezo"
    TYPE_LOAN_DISBURSEMENT = "loan_disbursement"
    TYPE_LOAN_REPAYMENT = "loan_repayment"
    TYPE_PENALTY = "penalty"
    TYPE_REVERSAL = "reversal"
    TYPE_ADJUSTMENT = "adjustment"

    TYPE_CHOICES = [
        (TYPE_SHARE, "Share contribution"),
        (TYPE_WELFARE, "Welfare contribution"),
        (TYPE_FINE, "Fine"),
        (TYPE_MCHECO, "Mchezo payout"),
        (TYPE_LOAN_DISBURSEMENT, "Loan disbursement"),
        (TYPE_LOAN_REPAYMENT, "Loan repayment"),
        (TYPE_PENALTY, "Penalty"),
        (TYPE_REVERSAL, "Reversal"),
        (TYPE_ADJUSTMENT, "Adjustment"),
    ]

    METHOD_CASH = "cash"
    METHOD_STK = "stk"
    METHOD_SYSTEM = "system"
    METHOD_CHOICES = [
        (METHOD_CASH, "Cash"),
        (METHOD_STK, "M-Pesa STK Push"),
        (METHOD_SYSTEM, "System"),
    ]

    STATUS_PENDING = "pending"
    STATUS_CONFIRMED = "confirmed"
    STATUS_REVERSED = "reversed"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_CONFIRMED, "Confirmed"),
        (STATUS_REVERSED, "Reversed"),
    ]

    group = models.ForeignKey(Group, on_delete=models.PROTECT, related_name="journal_entries")
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="journal_entries",
        null=True,
        blank=True,
    )
    entry_type = models.CharField(max_length=32, choices=TYPE_CHOICES)
    # Signed amount in KES cents: positive = money in / member credit,
    # negative = money out / member debit. Never zero.
    amount_minor = models.BigIntegerField()
    method = models.CharField(max_length=10, choices=METHOD_CHOICES, default=METHOD_CASH)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=STATUS_CONFIRMED)
    mpesa_receipt = models.CharField(max_length=64, blank=True, null=True, unique=True)
    reference = models.CharField(max_length=120, blank=True)
    notes = models.TextField(blank=True)
    receipt_number = models.CharField(max_length=20, unique=True, blank=True, null=True)
    reversal_of = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reversals",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="journal_entries_created",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    raw_payload = models.JSONField(blank=True, null=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["group", "member", "entry_type"]),
            models.Index(fields=["group", "status"]),
        ]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise ValueError("JournalEntry is append-only. Use reversal entries to correct.")
        if not self.amount_minor:
            raise ValueError("amount_minor must be non-zero.")
        super().save(*args, **kwargs)

    def save(self, *args, **kwargs):
        if self.pk is None and not self.receipt_number:
            # Generate a unique receipt number e.g., RCP-ABC123
            import random, string
            suffix = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
            self.receipt_number = f"RCP-{suffix}"
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("JournalEntry is append-only. Use reversal entries to correct.")

    def __str__(self):
        sign = "+" if self.amount_minor >= 0 else ""
        return f"{self.entry_type} {sign}{self.amount_minor} for {self.member or '-'}"


class PendingStkRequest(models.Model):
    STATUS_PENDING = "pending"
    STATUS_SUCCESS = "success"
    STATUS_FAILED = "failed"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_SUCCESS, "Success"),
        (STATUS_FAILED, "Failed"),
    ]

    group = models.ForeignKey(Group, on_delete=models.PROTECT, related_name="stk_requests")
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="stk_requests"
    )
    entry_type = models.CharField(max_length=32, choices=JournalEntry.TYPE_CHOICES)
    amount_minor = models.BigIntegerField()
    phone_number = models.CharField(max_length=15)
    checkout_request_id = models.CharField(max_length=64, unique=True, db_index=True)
    merchant_request_id = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_PENDING)
    result_code = models.CharField(max_length=10, blank=True)
    result_desc = models.TextField(blank=True)
    mpesa_receipt = models.CharField(max_length=64, blank=True, null=True)
    journal_entry = models.ForeignKey(
        JournalEntry, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="stk_request",
    )
    raw_callback = models.JSONField(blank=True, null=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="stk_requests_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]


class Loan(models.Model):
    STATUS_REQUESTED = "requested"
    STATUS_APPROVED = "approved"
    STATUS_REJECTED = "rejected"
    STATUS_DISBURSED = "disbursed"
    STATUS_REPAYING = "repaying"
    STATUS_CLOSED = "closed"
    STATUS_DEFAULTED = "defaulted"
    STATUS_CHOICES = [
        (STATUS_REQUESTED, "Requested"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_REJECTED, "Rejected"),
        (STATUS_DISBURSED, "Disbursed"),
        (STATUS_REPAYING, "Repaying"),
        (STATUS_CLOSED, "Closed"),
        (STATUS_DEFAULTED, "Defaulted"),
    ]

    ACTIVE_STATUSES = (STATUS_APPROVED, STATUS_DISBURSED, STATUS_REPAYING)

    group = models.ForeignKey(Group, on_delete=models.PROTECT, related_name="loans")
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="loans"
    )
    principal_minor = models.BigIntegerField()
    purpose = models.CharField(max_length=200, blank=True)
    term_periods = models.PositiveIntegerField()   # number of installments

    # Snapshotted at approval time — do not read Group settings at runtime.
    interest_rate = models.DecimalField(max_digits=5, decimal_places=2)
    interest_type = models.CharField(max_length=10)        # 'flat' | 'reducing'
    repayment_frequency = models.CharField(max_length=10)  # 'monthly' | 'weekly'
    penalty_rate = models.DecimalField(max_digits=5, decimal_places=2)

    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=STATUS_REQUESTED)
    requested_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    disbursed_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="loans_requested",
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        null=True, blank=True, related_name="loans_decided",
    )
    decision_note = models.TextField(blank=True)

    disbursement_entry = models.ForeignKey(
        JournalEntry, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="loan_disbursement",
    )

    class Meta:
        ordering = ["-requested_at", "-id"]
        indexes = [models.Index(fields=["group", "status"])]

    def __str__(self):
        return f"Loan #{self.pk} — {self.member.email} — {self.principal_minor}"


class LoanInstallment(models.Model):
    loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="installments")
    sequence = models.PositiveIntegerField()          # 1-based
    due_date = models.DateField()
    principal_due_minor = models.BigIntegerField()
    interest_due_minor = models.BigIntegerField()
    penalty_accrued_minor = models.BigIntegerField(default=0)
    principal_paid_minor = models.BigIntegerField(default=0)
    interest_paid_minor = models.BigIntegerField(default=0)
    penalty_paid_minor = models.BigIntegerField(default=0)

    class Meta:
        ordering = ["loan", "sequence"]
        unique_together = ("loan", "sequence")

    @property
    def is_paid(self):
        return (
            self.principal_paid_minor >= self.principal_due_minor
            and self.interest_paid_minor >= self.interest_due_minor
            and self.penalty_paid_minor >= self.penalty_accrued_minor
        )

class MchezoSelection(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="mchezo_selections")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    selected_at = models.DateTimeField(auto_now_add=True)
    season = models.IntegerField(default=1) # Increment when everyone has won


class Notification(models.Model):
    TYPE_GENERAL = "general"
    TYPE_MEETING = "meeting"
    TYPE_LOAN = "loan"
    TYPE_CHOICES = [
        (TYPE_GENERAL, "General"),
        (TYPE_MEETING, "Meeting"),
        (TYPE_LOAN, "Loan Due"),
    ]

    group = models.ForeignKey(Group, on_delete=models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True)
    notification_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default=TYPE_GENERAL)
    title = models.CharField(max_length=150)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

class Event(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE)
    title = models.CharField(max_length=100)
    date = models.DateTimeField()
    description = models.TextField(blank=True)

class NotificationReadStatus(models.Model):
    notification = models.ForeignKey('Notification', on_delete=models.CASCADE, related_name="read_statuses")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    read_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("notification", "user")


class Investment(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="investments")
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    amount_invested_minor = models.BigIntegerField()
    image = models.ImageField(upload_to='investments/', null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.title} - {self.amount_invested_minor}"

class ContributionObligation(models.Model):
    TYPE_MONTHLY = "monthly"
    TYPE_WEEKLY = "weekly"
    TYPE_CHOICES = [
        (TYPE_MONTHLY, "Monthly"),
        (TYPE_WEEKLY, "Weekly"),
    ]

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="obligations")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="obligations")
    period_start = models.DateField() # e.g., 2026-12-01
    period_end = models.DateField()   # e.g., 2026-12-31
    obligation_type = models.CharField(max_length=10, choices=TYPE_CHOICES, default=TYPE_MONTHLY)
    
    expected_shares_minor = models.BigIntegerField(default=0)
    expected_welfare_minor = models.BigIntegerField(default=0)
    
    # Meta to prevent duplicate obligations for the same period
    class Meta:
        unique_together = ("member", "period_start", "obligation_type")
        ordering = ["-period_start", "member__email"]

    def __str__(self):
        return f"{self.member.email} - {self.period_start} ({self.obligation_type})"

class MpesaTransaction(models.Model):
    STATUS_UNMATCHED = "unmatched"
    STATUS_MATCHED = "matched"
    STATUS_CHOICES = [
        (STATUS_UNMATCHED, "Unmatched"),
        (STATUS_MATCHED, "Matched"),
    ]

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="mpesa_transactions")
    receipt_number = models.CharField(max_length=64, unique=True)
    amount_minor = models.BigIntegerField()
    phone_number = models.CharField(max_length=15)
    transaction_date = models.DateTimeField()
    
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_UNMATCHED)
    matched_journal_entry = models.OneToOneField(
        JournalEntry, on_delete=models.SET_NULL, null=True, blank=True, related_name="mpesa_match"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.receipt_number} - {self.amount_minor}"
