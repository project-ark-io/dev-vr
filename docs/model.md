# The general model

The headset app only understands the shapes in [`src/model/schema.ts`](../src/model/schema.ts). Adapters translate real sources into them. This page shows how both Google Cloud and AWS fit.

## Systems

A system is a named part of the workspace: a list of repos, and the services whose `group` it names. Systems are set in the workspace config, because no cloud or code host knows them. Two systems are wired together on the map when a service in one calls a service in the other.

## Services

| `kind`     | Google Cloud                           | AWS                          |
| ---------- | -------------------------------------- | ---------------------------- |
| `compute`  | Cloud Run service                      | ECS service                  |
| `function` | Cloud Functions function               | Lambda function              |
| `database` | Firestore database, Cloud SQL instance | DynamoDB table, RDS instance |
| `queue`    | Pub/Sub topic or subscription          | SQS queue, SNS topic         |
| `storage`  | Cloud Storage bucket                   | S3 bucket                    |
| `website`  | Firebase Hosting site                  | Amplify app, CloudFront site |

| Field                  | Google Cloud                | AWS                         |
| ---------------------- | --------------------------- | --------------------------- |
| `cloudId`              | One configured project      | One configured account      |
| `id`                   | Set in the workspace config | Set in the workspace config |
| `environment`, `group` | Set in the workspace config | Set in the workspace config |
| `health`               | The resource's own state    | The resource's own state    |
| `updatedAt`            | Last update or release      | Last update                 |
| `version`              | `source-commit` label       | `source-commit` tag         |
| `parts`                | Functions grouped by name   | Functions grouped by name   |
| `activity`             | Cloud Monitoring totals     | CloudWatch totals           |
| `details`              | Revision, memory            | Task definition, memory     |

## Care

How well something is tended is worked out in the app, from `health`, `activity`, `Deploy.waiting` and `PullRequest.updatedAt` only. Adapters never decide it, so the same state looks the same on every cloud. [`test/neutral.test.ts`](../test/neutral.test.ts) fails if a cloud, code host or agent tool is named in the app outside its adapter.

## Where they differ

- **Scope:** a Google Cloud project spans regions, while most AWS calls cover one region. The AWS adapter takes a list of regions, and `parts` names the region only where a name appears twice.
- **Size of a database:** Firestore holds many collections in one database, while DynamoDB has one resource per table. `group` keeps the map comparable.
- **Connections:** neither cloud reports every dependency. Adapters report what they can read, and the workspace config can add the rest.
- **Traffic:** `activity` counts whatever each kind of service reports: requests, runs, reads or bytes. Google Cloud says nothing for a quiet hour, so that counts as zero. A read that fails gives null, shown as "not measured". CloudWatch fills the same shape: Lambda `Invocations` and `Errors`, load balancer `RequestCount` for ECS, CloudFront `Requests`, messages sent to SQS and SNS, and how many DynamoDB reads were timed.
- **Live version:** neither cloud reliably records a Git commit. `Deploy.commit` comes from the service's own label, or from the one pipeline run that was under way when the service changed. Otherwise it is null, shown as "not recorded", and never as up to date.

Both adapters pass the tests in [`test/contract/cloud.ts`](../test/contract/cloud.ts) and share one set of [grouping rules](../src/adapters/grouping.ts). The AWS one has only met made-up data so far, not a real account.
