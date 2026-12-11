from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from core.models import Group, Membership


class Command(BaseCommand):
    help = "Create or reset the default admin user and ensure the group exists."

    def handle(self, *args, **kwargs):
        User = get_user_model()
        email = "admin@chama.co.ke"
        password = "password123"

        # 1. Ensure the Group exists
        group, group_created = Group.objects.get_or_create(
            name="Umoja Chama",
            defaults={
                "monthly_contribution_minor": 200000,
                "welfare_fee_minor": 10000,
                "fine_amount_minor": 5000,
                "loan_interest_rate": 10,
                "loan_interest_type": "reducing",
                "penalty_rate": 5,
                "repayment_frequency": "monthly",
                "contribution_due_day": 5,
                "approval_threshold_minor": 1000000,
            },
        )
        self.stdout.write(f"Group: {group.name} (created={group_created})")

        # 2. Create or reset the admin user
        user, user_created = User.objects.get_or_create(
            email=email,
            defaults={"full_name": "Treasurer", "is_staff": True, "is_active": True},
        )
        user.set_password(password)
        user.is_staff = True
        user.is_active = True
        user.full_name = user.full_name or "Treasurer"
        user.save()
        self.stdout.write(f"User: {user.email} (created={user_created}) — password set")

        # 3. Ensure the membership exists and is active admin
        membership, m_created = Membership.objects.get_or_create(
            group=group, user=user,
            defaults={"role": "admin", "status": "active"},
        )
        if not m_created:
            membership.role = "admin"
            membership.status = "active"
            membership.save()
        self.stdout.write(
            f"Membership: {user.email} in {group.name} as {membership.role} ({membership.status})"
        )

        self.stdout.write(self.style.SUCCESS("Admin setup complete."))