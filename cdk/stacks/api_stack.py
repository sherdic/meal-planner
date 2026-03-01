"""
ApiStack — API Gateway HTTP API + Cognito User Pool

Architecture:
  CloudFront → API Gateway HTTP API (JWT Authorizer → Cognito) → Lambda
"""
import aws_cdk as cdk
from aws_cdk import (
    Stack,
    aws_apigatewayv2 as apigwv2,
    aws_apigatewayv2_authorizers as authorizers,
    aws_apigatewayv2_integrations as integrations,
    aws_cognito as cognito,
    aws_lambda as lambda_,
)
from constructs import Construct


class ApiStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        main_lambda: lambda_.Function,
        cloudfront_domain: str = "",
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)
        self._cloudfront_domain = cloudfront_domain

        # ── Cognito User Pool ──────────────────────────────────────────────
        self.user_pool = cognito.UserPool(
            self, "RemyUserPool",
            user_pool_name="remy-users",
            self_sign_up_enabled=False,  # Single user — no self-registration
            sign_in_aliases=cognito.SignInAliases(username=True, email=True),
            standard_attributes=cognito.StandardAttributes(
                email=cognito.StandardAttribute(required=True, mutable=True),
            ),
            password_policy=cognito.PasswordPolicy(
                min_length=12,
                require_lowercase=True,
                require_uppercase=True,
                require_digits=True,
                require_symbols=False,
            ),
            account_recovery=cognito.AccountRecovery.EMAIL_ONLY,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        # App client for the React SPA (no secret — public client)
        self.user_pool_client = cognito.UserPoolClient(
            self, "RemyWebClient",
            user_pool=self.user_pool,
            user_pool_client_name="remy-web",
            generate_secret=False,
            auth_flows=cognito.AuthFlow(
                user_srp=True,
                user_password=True,
            ),
            o_auth=cognito.OAuthSettings(
                flows=cognito.OAuthFlows(
                    authorization_code_grant=True,
                    implicit_code_grant=False,
                ),
                scopes=[
                    cognito.OAuthScope.OPENID,
                    cognito.OAuthScope.EMAIL,
                    cognito.OAuthScope.PROFILE,
                ],
                # Callback URLs — localhost for development + CloudFront for production
                callback_urls=[
                    "http://localhost:5173/callback",
                    "https://localhost:5173/callback",
                    *(
                        [f"https://{cloudfront_domain}/callback"]
                        if cloudfront_domain else []
                    ),
                ],
                logout_urls=[
                    "http://localhost:5173",
                    "https://localhost:5173",
                    *(
                        [f"https://{cloudfront_domain}"]
                        if cloudfront_domain else []
                    ),
                ],
            ),
            id_token_validity=cdk.Duration.hours(1),
            access_token_validity=cdk.Duration.hours(1),
            refresh_token_validity=cdk.Duration.days(30),
            prevent_user_existence_errors=True,
        )

        # Cognito Hosted UI domain
        self.user_pool_domain = cognito.UserPoolDomain(
            self, "RemyDomain",
            user_pool=self.user_pool,
            cognito_domain=cognito.CognitoDomainOptions(
                domain_prefix="remy-app",
            ),
        )

        # ── API Gateway HTTP API ───────────────────────────────────────────
        # JWT Authorizer using Cognito
        jwt_authorizer = authorizers.HttpJwtAuthorizer(
            "CognitoAuthorizer",
            jwt_issuer=f"https://cognito-idp.{self.region}.amazonaws.com/{self.user_pool.user_pool_id}",
            jwt_audience=[self.user_pool_client.user_pool_client_id],
        )

        # Lambda integration
        lambda_integration = integrations.HttpLambdaIntegration(
            "MainLambdaIntegration",
            handler=main_lambda,
        )

        # HTTP API
        self.http_api = apigwv2.HttpApi(
            self, "RemyHttpApi",
            api_name="remy-api",
            description="Remy Meal Planner API",
            cors_preflight=apigwv2.CorsPreflightOptions(
                allow_headers=["Content-Type", "Authorization", "X-Amz-Date",
                               "X-Api-Key", "X-Amz-Security-Token"],
                allow_methods=[
                    apigwv2.CorsHttpMethod.GET,
                    apigwv2.CorsHttpMethod.POST,
                    apigwv2.CorsHttpMethod.PUT,
                    apigwv2.CorsHttpMethod.DELETE,
                    apigwv2.CorsHttpMethod.PATCH,
                    apigwv2.CorsHttpMethod.OPTIONS,
                ],
                allow_origins=[
                    "http://localhost:5173",
                    "https://localhost:5173",
                    *(
                        [f"https://{cloudfront_domain}"]
                        if cloudfront_domain else []
                    ),
                ],
                max_age=cdk.Duration.days(1),
            ),
        )

        # Route all authenticated traffic to the main Lambda
        # Slack endpoints do NOT use JWT auth (Slack uses HMAC signing)
        self.http_api.add_routes(
            path="/api/slack/{proxy+}",
            methods=[apigwv2.HttpMethod.ANY],
            integration=lambda_integration,
            # No authorizer — Slack verified by HMAC in the handler
        )

        # Kroger OAuth redirect endpoints — no JWT (browser redirect flow)
        self.http_api.add_routes(
            path="/api/auth/kroger",
            methods=[apigwv2.HttpMethod.GET],
            integration=lambda_integration,
        )
        self.http_api.add_routes(
            path="/api/auth/kroger/callback",
            methods=[apigwv2.HttpMethod.GET],
            integration=lambda_integration,
        )

        # CORS preflight for all /api/* routes — must be unauthenticated.
        # HTTP API's built-in CORS handler doesn't intercept OPTIONS when a
        # matching route (ANY) exists with an authorizer, so we add an explicit
        # OPTIONS route with no auth to handle browser preflight requests.
        self.http_api.add_routes(
            path="/api/{proxy+}",
            methods=[apigwv2.HttpMethod.OPTIONS],
            integration=lambda_integration,
        )

        # All other /api/* routes require Cognito JWT
        self.http_api.add_routes(
            path="/api/{proxy+}",
            methods=[apigwv2.HttpMethod.ANY],
            integration=lambda_integration,
            authorizer=jwt_authorizer,
        )

        # Health check — no auth
        self.http_api.add_routes(
            path="/health",
            methods=[apigwv2.HttpMethod.GET],
            integration=lambda_integration,
        )

        # Grant Lambda permission to be invoked by API Gateway
        main_lambda.grant_invoke(
            cdk.aws_iam.ServicePrincipal("apigateway.amazonaws.com")
        )

        self.api_url = self.http_api.url or ""

        # ── Outputs ────────────────────────────────────────────────────────
        cdk.CfnOutput(self, "ApiUrl", value=self.api_url)
        cdk.CfnOutput(self, "UserPoolId", value=self.user_pool.user_pool_id)
        cdk.CfnOutput(self, "UserPoolClientId",
                      value=self.user_pool_client.user_pool_client_id)
        cdk.CfnOutput(
            self, "CognitoHostedUiUrl",
            value=f"https://remy-app.auth.{self.region}.amazoncognito.com",
        )
