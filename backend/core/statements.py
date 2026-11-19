import csv
from io import StringIO
from datetime import date

from django.http import HttpResponse
from django.contrib.auth import get_user_model

from .models import JournalEntry, Group

User = get_user_model()


def _fmt_minor(minor: int) -> str:
    """Signed display string: 1,250.00 / -1,250.00"""
    sign = "-" if minor < 0 else ""
    minor = abs(minor)
    return f"{sign}{minor // 100:,}.{minor % 100:02d}"


def member_statement_csv(*, group: Group, member, date_from: date = None, date_to: date = None):
    qs = (
        JournalEntry.objects.filter(group=group, member=member)
        .select_related("created_by")
        .order_by("created_at", "id")
    )
    if date_from:
        qs = qs.filter(created_at__date__gte=date_from)
    if date_to:
        qs = qs.filter(created_at__date__lte=date_to)

    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow([
        "Date", "Type", "Status", "Method", "Amount (KES)",
        "M-Pesa Receipt", "Reference", "Notes", "Recorded By",
    ])
    running = 0
    for e in qs:
        running += e.amount_minor
        writer.writerow([
            e.created_at.strftime("%Y-%m-%d %H:%M"),
            e.entry_type,
            e.status,
            e.method,
            _fmt_minor(e.amount_minor),
            e.mpesa_receipt or "",
            e.reference,
            e.notes,
            e.created_by.email if e.created_by else "",
        ])
    writer.writerow([])
    writer.writerow(["Net balance (KES)", _fmt_minor(running)])

    response = HttpResponse(buffer.getvalue(), content_type="text/csv")
    filename = f"statement_{member.email}_{date_from or 'start'}_{date_to or 'end'}.csv"
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


def group_statement_csv(*, group: Group, date_from: date = None, date_to: date = None):
    qs = (
        JournalEntry.objects.filter(group=group)
        .select_related("member", "created_by")
        .order_by("created_at", "id")
    )
    if date_from:
        qs = qs.filter(created_at__date__gte=date_from)
    if date_to:
        qs = qs.filter(created_at__date__lte=date_to)

    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow([
        "Date", "Member", "Type", "Status", "Method", "Amount (KES)",
        "M-Pesa Receipt", "Reference", "Notes", "Recorded By",
    ])
    for e in qs:
        writer.writerow([
            e.created_at.strftime("%Y-%m-%d %H:%M"),
            e.member.email if e.member else "",
            e.entry_type,
            e.status,
            e.method,
            _fmt_minor(e.amount_minor),
            e.mpesa_receipt or "",
            e.reference,
            e.notes,
            e.created_by.email if e.created_by else "",
        ])

    response = HttpResponse(buffer.getvalue(), content_type="text/csv")
    filename = f"group_statement_{date_from or 'start'}_{date_to or 'end'}.csv"
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response