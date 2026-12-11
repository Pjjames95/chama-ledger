from django.contrib.auth.backends import ModelBackend
from django.contrib.auth import get_user_model
from core.models import Membership

User = get_user_model()

class EmailBackend(ModelBackend):
    def authenticate(self, request, username=None, password=None, email=None, **kwargs):
        login_email = email or username
        if login_email is None or password is None:
            return None
        try:
            user = User.objects.get(email=login_email)
        except User.DoesNotExist:
            User().set_password(password)  # mitigate timing attacks
            return None

        if not user.check_password(password):
            return None
        if not user.is_active:
            return None

        membership = Membership.objects.filter(user=user).first()
        if membership:
            if membership.status == Membership.STATUS_SUSPENDED:
                raise PermissionError("suspended")
            if membership.status == Membership.STATUS_PENDING:
                raise PermissionError("pending")

        return user if self.user_can_authenticate(user) else None