# The general model

The headset app only understands the shapes in [`src/model/schema.ts`](../src/model/schema.ts). Adapters translate real sources into them. This page is the check, done on paper before any cloud adapter was written, that both Google Cloud and AWS fit.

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

| Field                  | Google Cloud                | AWS                               |
| ---------------------- | --------------------------- | --------------------------------- |
| `cloudId`              | One configured project      | One configured account and region |
| `id`                   | Resource name               | ARN                               |
| `environment`, `group` | Set in the workspace config | Set in the workspace config       |
| `health`               | Cloud Monitoring            | CloudWatch                        |
| `details`              | Revision, memory            | Task definition, memory           |

## Where they differ

- **Scope:** a Google Cloud project spans regions, while most AWS calls cover one region. The AWS adapter will need a list of regions.
- **Size of a database:** Firestore holds many collections in one database, while DynamoDB has one resource per table. `group` keeps the map comparable.
- **Connections:** neither cloud reports every dependency. Adapters report what they can read, and the workspace config can add the rest.
- **Live version:** neither cloud reliably records a Git commit. `Deploy.commit` is null unless a deploy recorded one.

These are expectations until both adapters pass the tests in [`test/contract/cloud.ts`](../test/contract/cloud.ts).
