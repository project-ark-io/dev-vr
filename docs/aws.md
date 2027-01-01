# Use AWS

The AWS adapter has only been tested with made-up data, not a real account.

## Set up

1. Install the [AWS command-line tool](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), version 2.
2. Create a role that has only [this policy](aws-policy.json). It allows exactly the calls the app makes, and all of them only read.
3. Give the tool a profile that signs in to that role for a short time, such as with `aws configure sso`. The app runs the tool and never holds a key. When the sign-in runs out, the map says it couldn't reach this cloud until you sign in again.
4. Add the account to `clouds` in your `workspace.json`:

```json
{
  "id": "shop-aws",
  "adapter": "aws",
  "settings": {
    "account": "123456789012",
    "profile": "dev-vr",
    "regions": ["us-east-1", "eu-west-1"],
    "environment": "prod",
    "services": [
      { "id": "orders", "name": "orders", "group": "Orders", "type": "lambda", "match": "order.*" }
    ]
  }
}
```

`type` is one of `lambda`, `ecs`, `cloudfront`, `dynamodb`, `rds`, `sqs`, `sns` or `s3`. Only the types you list are read. Use one entry in `clouds` for each account. To keep two regions apart on the map, use one entry for each region.

The app shows nothing if the profile is signed in to a different account.

## What it can't tell you

- **Health:** SQS, SNS and S3 don't report any, so they show as unknown.
- **Traffic:** RDS reports no count of its use. An ECS service is measured only behind an Application Load Balancer.
- **Last change:** DynamoDB, RDS, SQS, SNS and S3 don't say when they last changed, so what is waiting to ship to them is unknown.
- **Secrets:** AWS sends each function's environment variables along with its details. The app drops them straight away, but they do reach this computer. Nothing in the policy can leave them out.

## Cost

CloudWatch charges for each metric read, about $0.01 for every 1,000. The app reads 2 for each function, 2 for each ECS load balancer target, 4 for each DynamoDB table and 1 for each queue, topic or website. It reuses the totals for 10 minutes, so 50 functions cost about $0.15 for a full day with the space open.
