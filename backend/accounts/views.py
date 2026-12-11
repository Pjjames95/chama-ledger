from django.shortcuts import render

# Create your views here.
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django.contrib.auth import authenticate
from .serializers import RegisterSerializer, UserSerializer
from django.contrib.auth import get_user_model
from core.models import Group, Membership

User = get_user_model()

class RegisterView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        email = request.data.get("email")
        full_name = request.data.get("full_name", "")
        phone_number = request.data.get("phone_number", "")
        password = request.data.get("password")

        if not email or not password:
            return Response({"detail": "Email and password are required."}, status=400)

        if User.objects.filter(email=email).exists():
            return Response({"detail": "Email already registered."}, status=400)

        # Create the user
        user = User.objects.create_user(
            email=email, password=password,
            full_name=full_name, phone_number=phone_number,
        )

        # Attach to the group as PENDING
        group = Group.objects.first()
        if group:
            Membership.objects.create(
                group=group, user=user, 
                role="member", 
                status=Membership.STATUS_PENDING,
            )

        # Do NOT auto-login. Return a message instead.
        return Response({
            "detail": "Registration successful. Your account is pending approval by the group treasurer.",
            "status": "pending"
        }, status=201)


class LoginView(APIView):
    permission_classes = [] # Allow anyone to hit login
    authentication_classes = []

    def post(self, request):
        email = request.data.get("email")
        password = request.data.get("password")
        
        print(f"DEBUG LOGIN ATTEMPT: email={email}, password_length={len(password) if password else 0}")

        try:
            user = authenticate(request, email=email, password=password)
        except PermissionError as e:
            print(f"DEBUG LOGIN SUSPENDED: {e}")
            return Response({"detail": str(e)}, status=403)
        except Exception as e:
            print(f"DEBUG LOGIN EXCEPTION: {e}")
            return Response({"detail": "Server error during login."}, status=500)

        if user is None:
            print(f"DEBUG LOGIN FAILED: Invalid credentials for {email}")
            return Response({"detail": "Invalid email or password."}, status=401)
        
        print(f"DEBUG LOGIN SUCCESS: {user.email}")
        token, _ = Token.objects.get_or_create(user=user)
        
        # Include the role for the frontend
        membership = user.memberships.first()
        role = membership.role if membership else "member"
        
        return Response({
            "token": token.key,
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "phone_number": user.phone_number,
                "is_staff": user.is_staff,
                "role": role,
                "must_change_password": getattr(user, 'must_change_password', False)
            }
        })



class LogoutView(APIView):
    def post(self, request):
        # Deleting the token invalidates it — server-enforced logout [citation:1]
        request.user.auth_token.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        new_password = request.data.get("new_password")

        if not new_password or len(new_password) < 6:
            return Response({"detail": "Password must be at least 6 characters."}, status=400)

        user.set_password(new_password)
        # If you added the must_change_password field, uncomment the line below:
        # user.must_change_password = False
        user.save()

        return Response({"detail": "Password updated successfully."})