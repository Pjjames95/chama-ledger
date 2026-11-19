from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from core.models import Group, Membership

User = get_user_model()


class Command(BaseCommand):
    help = "Seed one Chama group, one admin, and two demo members."

    def handle(self, *args, **kwargs):
        group, created = Group.objects.get_or_create(
            name="Umoja Chama",
            defaults={
                "monthly_contribution_minor": 200000,   # KES 2,000
                "welfare_fee_minor": 10000,             # KES 100
                "fine_amount_minor": 5000,              # KES 50
                "loan_interest_rate": 10,
                "loan_interest_type": "reducing",
                "penalty_rate": 5,
                "repayment_frequency": "monthly",
            },
        )
        self.stdout.write(self.style.SUCCESS(f"Group: {group.name}"))

        def ensure_user(email, name, phone, role, is_staff=False):
            user, _ = User.objects.get_or_create(
                email=email,
                defaults={"full_name": name, "phone_number": phone, "is_staff": is_staff},
            )
            user.set_password("password123")
            user.save()
            Membership.objects.get_or_create(group=group, user=user, defaults={"role": role})
            self.stdout.write(f"  {email}  [{role}]")

        ensure_user("admin@chama.co.ke", "Treasurer Wanjiku", "254712000001", "admin", is_staff=True)
        ensure_user("member1@chama.co.ke", "Member Otieno", "254712000002", "member")
        ensure_user("member2@chama.co.ke", "Member Akinyi", "254712000003", "member")

        self.stdout.write(self.style.SUCCESS("Seeding complete."))