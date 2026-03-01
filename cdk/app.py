#!/usr/bin/env python3
"""
Remy Meal Planner — AWS CDK Application Entry Point

Deploys all infrastructure stacks for the Remy meal planning application.
Stacks are deployed in dependency order:
  1. DatabaseStack     — DynamoDB table + S3 assets bucket
  2. ComputeStack      — Lambda functions (depends on Database)
  3. ApiStack          — API Gateway + Cognito (depends on Compute)
  4. FrontendStack     — S3 + CloudFront (depends on Api for CORS)
  5. SchedulerStack    — EventBridge schedulers (depends on Compute)
"""
import aws_cdk as cdk
from stacks.database_stack import DatabaseStack
from stacks.compute_stack import ComputeStack
from stacks.api_stack import ApiStack
from stacks.frontend_stack import FrontendStack
from stacks.scheduler_stack import SchedulerStack

app = cdk.App()

# Environment — pull from CDK context or use default account/region
env = cdk.Environment(
    account=app.node.try_get_context("account"),
    region=app.node.try_get_context("region") or "us-east-1",
)

# Known CloudFront domain (set after first deployment)
CLOUDFRONT_DOMAIN = "d1t0hzpuy75st9.cloudfront.net"

# Stack 1: Database (DynamoDB + S3)
db_stack = DatabaseStack(app, "RemyDatabaseStack", env=env)

# Stack 2: Compute (Lambda functions)
compute_stack = ComputeStack(
    app, "RemyComputeStack",
    table=db_stack.table,
    assets_bucket=db_stack.assets_bucket,
    cloudfront_domain=CLOUDFRONT_DOMAIN,
    env=env,
)
compute_stack.add_dependency(db_stack)

# Stack 3: API Gateway + Cognito
api_stack = ApiStack(
    app, "RemyApiStack",
    main_lambda=compute_stack.main_lambda,
    cloudfront_domain=CLOUDFRONT_DOMAIN,
    env=env,
)
api_stack.add_dependency(compute_stack)

# Stack 4: Frontend (S3 + CloudFront)
frontend_stack = FrontendStack(
    app, "RemyFrontendStack",
    api_url=api_stack.api_url,
    env=env,
)
frontend_stack.add_dependency(api_stack)

# Stack 5: Schedulers (EventBridge)
scheduler_stack = SchedulerStack(
    app, "RemySchedulerStack",
    weekly_planner_fn=compute_stack.weekly_planner_fn,
    hellofresh_fn=compute_stack.hellofresh_fn,
    kroger_fn=compute_stack.kroger_fn,
    garmin_fn=compute_stack.garmin_fn,
    inventory_fn=compute_stack.inventory_fn,
    reminder_fn=compute_stack.reminder_fn,
    env=env,
)
scheduler_stack.add_dependency(compute_stack)

app.synth()
