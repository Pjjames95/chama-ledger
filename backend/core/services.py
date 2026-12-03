from .models import SettingsAuditLog, ApprovalRequest

TRACKED_FIELDS = (
    "name",
    "monthly_contribution_minor",
    "welfare_fee_minor",
    "fine_amount_minor",
    "loan_interest_rate",
    "loan_interest_type",
    "penalty_rate",
    "repayment_frequency",
)


def record_settings_changes(group, new_data, changed_by):
    """Compare incoming data against current group fields; log each change."""
    for field in TRACKED_FIELDS:
        if field not in new_data:
            continue
        old = getattr(group, field)
        new = new_data[field]
        if str(old) != str(new):
            SettingsAuditLog.objects.create(
                group=group,
                changed_by=changed_by,
                field_name=field,
                old_value=str(old),
                new_value=str(new),
            )

def requires_approval(group, amount_minor):
    """Returns True if the amount exceeds the group's approval threshold."""
    return amount_minor >= group.approval_threshold_minor