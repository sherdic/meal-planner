"""
SchedulerStack — EventBridge Schedulers for all cron jobs

Schedules (all times Eastern / US-East-1):
  - weekly_planner    : Wednesday 6:00 PM ET
  - hellofresh        : Wednesday 7:00 PM ET
  - kroger            : Thursday 8:00 PM ET
  - garmin_sync       : Daily 6:00 AM ET
  - inventory         : Daily 11:00 PM ET
  - reminder          : See reminder_sender for per-reminder scheduling
"""
import aws_cdk as cdk
from aws_cdk import (
    Stack,
    aws_lambda as lambda_,
    aws_iam as iam,
    aws_scheduler as scheduler,
)
from constructs import Construct


def _make_lambda_schedule(
    scope: Construct,
    schedule_id: str,
    schedule_expression: str,
    target_fn: lambda_.Function,
    description: str,
    scheduler_role: iam.Role,
    payload: dict | None = None,
) -> scheduler.CfnSchedule:
    """Helper to create an EventBridge Scheduler targeting a Lambda."""
    import json
    return scheduler.CfnSchedule(
        scope, schedule_id,
        name=schedule_id.lower().replace("_", "-"),
        description=description,
        schedule_expression=schedule_expression,
        schedule_expression_timezone="America/New_York",
        flexible_time_window=scheduler.CfnSchedule.FlexibleTimeWindowProperty(
            mode="OFF",
        ),
        target=scheduler.CfnSchedule.TargetProperty(
            arn=target_fn.function_arn,
            role_arn=scheduler_role.role_arn,
            input=json.dumps(payload or {}),
            retry_policy=scheduler.CfnSchedule.RetryPolicyProperty(
                maximum_retry_attempts=2,
                maximum_event_age_in_seconds=3600,
            ),
        ),
        state="ENABLED",
    )


class SchedulerStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        weekly_planner_fn: lambda_.Function,
        hellofresh_fn: lambda_.Function,
        kroger_fn: lambda_.Function,
        garmin_fn: lambda_.Function,
        inventory_fn: lambda_.Function,
        reminder_fn: lambda_.Function,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ── IAM Role for EventBridge Scheduler ────────────────────────────
        # One role that can invoke all target Lambdas
        scheduler_role = iam.Role(
            self, "SchedulerRole",
            role_name="remy-scheduler-role",
            assumed_by=iam.ServicePrincipal("scheduler.amazonaws.com"),
        )
        for fn in [weekly_planner_fn, hellofresh_fn, kroger_fn,
                   garmin_fn, inventory_fn, reminder_fn]:
            fn.grant_invoke(scheduler_role)

        # ── Weekly Planner: Wednesday 6:00 PM ET ──────────────────────────
        _make_lambda_schedule(
            self, "WeeklyPlannerSchedule",
            schedule_expression="cron(0 18 ? * WED *)",
            target_fn=weekly_planner_fn,
            description="Remy: Generate weekly meal plan every Wednesday 6PM ET",
            scheduler_role=scheduler_role,
        )

        # ── HelloFresh Selector: Wednesday 7:00 PM ET ─────────────────────
        _make_lambda_schedule(
            self, "HelloFreshSchedule",
            schedule_expression="cron(0 19 ? * WED *)",
            target_fn=hellofresh_fn,
            description="Remy: Select HelloFresh meals every Wednesday 7PM ET",
            scheduler_role=scheduler_role,
        )

        # ── Kroger Cart Builder: Thursday 8:00 PM ET ──────────────────────
        _make_lambda_schedule(
            self, "KrogerSchedule",
            schedule_expression="cron(0 20 ? * THU *)",
            target_fn=kroger_fn,
            description="Remy: Build Kroger grocery cart every Thursday 8PM ET",
            scheduler_role=scheduler_role,
        )

        # ── Garmin Sync: Daily 6:00 AM ET ─────────────────────────────────
        _make_lambda_schedule(
            self, "GarminSchedule",
            schedule_expression="cron(0 6 * * ? *)",
            target_fn=garmin_fn,
            description="Remy: Sync Garmin activity data daily at 6AM ET",
            scheduler_role=scheduler_role,
        )

        # ── Inventory Depletion: Daily 11:00 PM ET ────────────────────────
        _make_lambda_schedule(
            self, "InventorySchedule",
            schedule_expression="cron(0 23 * * ? *)",
            target_fn=inventory_fn,
            description="Remy: Auto-deplete inventory from prior day meals at 11PM ET",
            scheduler_role=scheduler_role,
        )

        # Note: Reminder schedules are created dynamically by the reminder
        # configuration system. The reminder_fn Lambda is the target for all
        # dynamically-created reminder schedules.
        cdk.CfnOutput(self, "ReminderFnArn", value=reminder_fn.function_arn)
        cdk.CfnOutput(self, "SchedulerRoleArn", value=scheduler_role.role_arn)
