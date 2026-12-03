from rest_framework.permissions import BasePermission, SAFE_METHODS
from .models import Membership

class IsGroupAdmin(BasePermission):
    """
    Use for endpoints where:
      - GET/list is fine for any authenticated member (read group settings)
      - Writes require admin role
    """

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return self._user_is_admin(request.user)

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        group = getattr(obj, "group", obj)
        return self._user_is_admin(request.user, group)

    def _user_is_admin(self, user, group=None):
        qs = user.memberships.filter(role="admin")
        if group is not None:
            qs = qs.filter(group=group)
        return qs.exists()


class IsAdminOnly(BasePermission):
    """Admin-required for ALL methods, including reads."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        # This is the critical line: check the Membership model
        return request.user.memberships.filter(role="admin").exists()

class IsActiveMember(BasePermission):
    message = "Your account has been suspended."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        
        # Check if they are suspended
        membership = Membership.objects.filter(user=request.user).first()
        if membership and membership.status == Membership.STATUS_SUSPENDED:
            # Returning False triggers a 403 with the message above
            return False 
            
        return True