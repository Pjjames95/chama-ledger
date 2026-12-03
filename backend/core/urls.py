from django.urls import path
from .views import (
    AdminRegisterMemberView, ChangePasswordView, ComplianceSummaryView, GroupStatementView, HealthView, GroupView, GroupSettingsView, InvestmentListCreateView, LoanPenaltyAccrualView, ManualMatchView, MarkNotificationReadView, MchezoHistoryView, MemberExitView, MemberNextDueView, MemberSummaryView, MemberStatementView, MembershipListView, MyObligationHistoryView, MyObligationView, SettingsAuditView,
    JournalListView, MemberBalanceView, GroupTotalsView, ReversalView,
    ContributionListView, CashContributionCreateView, ContributionVoidView,
    ActivityFeedView, MyContributionsView,
    StkInitiateView, StkStatusView, StkCallbackView,
    LoanListCreateView, LoanApproveView, LoanRejectView, LoanDisburseView, LoanRepaymentView, LoanPenaltyAccrualView, MchezoSpinView, NotificationListView, NotificationCreateView, ObligationGenerateView, UnmatchedMpesaView
)

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("group/", GroupView.as_view(), name="group"),
    path("group/settings/", GroupSettingsView.as_view(), name="group-settings"),
    path("group/members/", MembershipListView.as_view(), name="group-members"),
    path("group/settings/logs/", SettingsAuditView.as_view(), name="group-settings-logs"),
    path("group/totals/", GroupTotalsView.as_view(), name="group-totals"),

    path("journal/", JournalListView.as_view(), name="journal-list"),
    path("journal/<int:entry_id>/reverse/", ReversalView.as_view(), name="journal-reverse"),

    path("contributions/", ContributionListView.as_view(), name="contribution-list"),
    path("contributions/cash/", CashContributionCreateView.as_view(), name="contribution-cash"),
    path("contributions/<int:entry_id>/void/", ContributionVoidView.as_view(), name="contribution-void"),
    path("contributions/mine/", MyContributionsView.as_view(), name="contribution-mine"),

    path("activity/", ActivityFeedView.as_view(), name="activity-feed"),

    path("balance/<str:member_email>/", MemberBalanceView.as_view(), name="member-balance"),

    path("stk/initiate/", StkInitiateView.as_view(), name="stk-initiate"),
    path("stk/status/<str:checkout_id>/", StkStatusView.as_view(), name="stk-status"),
    path("mpesa/callback/", StkCallbackView.as_view(), name="mpesa-callback"),

    path("loans/", LoanListCreateView.as_view(), name="loan-list"),
    path("loans/<int:loan_id>/approve/", LoanApproveView.as_view(), name="loan-approve"),
    path("loans/<int:loan_id>/reject/", LoanRejectView.as_view(), name="loan-reject"),
    path("loans/<int:loan_id>/disburse/", LoanDisburseView.as_view(), name="loan-disburse"),
    path("loans/<int:loan_id>/repay/", LoanRepaymentView.as_view(), name="loan-repay"),
    path("loans/<int:loan_id>/accrue-penalties/", LoanPenaltyAccrualView.as_view(), name="loan-accrue-penalties"),
    path("statements/member/<str:member_email>/", MemberStatementView.as_view(), name="statement-member"),
    path("statements/group/", GroupStatementView.as_view(), name="statement-group"),
    path("members/summary/", MemberSummaryView.as_view(), name="members-summary"),
    path("members/<str:member_email>/exit/", MemberExitView.as_view(), name="member-exit"),
    path("loans/next-due/", MemberNextDueView.as_view(), name="loan-next-due"), 
    path("mchezo/spin/", MchezoSpinView.as_view(), name="mchezo-spin"),
    path("notifications/", NotificationListView.as_view(), name="notifications-list"),
    path("notifications/send/", NotificationCreateView.as_view(), name="notifications-send"),
    path("change-password/", ChangePasswordView.as_view(), name="change-password"),
    path("notifications/<int:notification_id>/read/", MarkNotificationReadView.as_view(), name="notification-read"),
    path("mchezo/history/", MchezoHistoryView.as_view(), name="mchezo-history"),
    path("members/register/", AdminRegisterMemberView.as_view(), name="members-register"),
    path("investments/", InvestmentListCreateView.as_view(), name="investments-list"),
    path("obligations/generate/", ObligationGenerateView.as_view(), name="obligations-generate"),
    path("obligations/compliance/", ComplianceSummaryView.as_view(), name="obligations-compliance"),
    path("obligations/mine/", MyObligationView.as_view(), name="obligations-mine"),
    path("obligations/history/", MyObligationHistoryView.as_view(), name="obligations-history"),
    path("reconciliation/unmatched/", UnmatchedMpesaView.as_view(), name="reconciliation-unmatched"),
    path("reconciliation/match/", ManualMatchView.as_view(), name="reconciliation-match"),
]