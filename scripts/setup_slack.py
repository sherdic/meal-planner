#!/usr/bin/env python3
"""
Slack App Configuration Helper

Prints the configuration needed for your Slack app at https://api.slack.com/apps
after you have the deployed API Gateway URL.
"""

import sys

def main():
    api_url = input("Enter your API Gateway URL (from CDK output): ").strip().rstrip("/")

    print("\n" + "═" * 60)
    print("  Slack App Configuration")
    print("═" * 60)

    print(f"""
📋 Go to https://api.slack.com/apps and configure:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Interactivity & Shortcuts
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Request URL: {api_url}/api/slack/interactive

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Event Subscriptions
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Request URL: {api_url}/api/slack/events

  Subscribe to bot events:
  • message.im (for DM messages)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Slash Commands — create each:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  /plan
    URL: {api_url}/api/slack/commands
    Hint: Show this week's meal plan

  /dinner
    URL: {api_url}/api/slack/commands
    Hint: What's for dinner tonight

  /replan
    URL: {api_url}/api/slack/commands
    Hint: Replan meals [tonight|tuesday|week]

  /swap
    URL: {api_url}/api/slack/commands
    Hint: Swap a meal [day] [dinner|lunch|breakfast]

  /inventory
    URL: {api_url}/api/slack/commands
    Hint: Show inventory or add items

  /log-weight
    URL: {api_url}/api/slack/commands
    Hint: Log your weight [lbs]

  /recipe
    URL: {api_url}/api/slack/commands
    Hint: Show recipe for a meal

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  OAuth Scopes (Bot Token):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  chat:write
  commands
  im:write
  users:read
""")

if __name__ == "__main__":
    main()
