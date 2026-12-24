# Deploy Users from GitHub Actions

The **Deploy Users to EC2** workflow replaces the manual sequence of
`pre-build.sh`, `deploy.sh`, and `aws/build-users.sh`. Like the API deployment,
it is manually triggered on the repository's default branch and uses the
`production` GitHub environment, AWS OIDC, ECR, and Systems Manager (SSM).
Pushes and pull requests continue to run CI without deploying.

The workflow runs Sass compilation, lint, typecheck, the full test suite with
coverage, and a Next.js build before obtaining AWS credentials. It does not run
`yarn format`, because a release should validate committed source rather than
rewrite it. The production Docker build uses the existing Dockerfile, including
its BuildKit `_env` secret. The workflow compiles Sass in the Docker context and
creates the otherwise empty `.yarn` directory required by that Dockerfile.

## GitHub configuration

Create the `production` environment and restrict deployment branches to the
repository's default branch. Configure these environment variables:

| Variable              | Value                                                      |
| --------------------- | ---------------------------------------------------------- |
| `AWS_DEPLOY_ROLE_ARN` | GitHub OIDC deployment role ARN                            |
| `DEPLOY_INSTANCE_ID`  | Existing SSM-managed EC2 instance ID                       |
| `DEPLOY_DIRECTORY`    | Absolute path to the existing production Compose directory |
| `DEPLOY_USER`         | Existing Docker-capable operator, usually `ec2-user`       |

Add the environment secret **`USERS_BUILD_ENV`** containing the multiline `.env`
values required by the Users production build. Populate it through GitHub's
secret settings; do not commit the values. The workflow writes it to a private
temporary file outside the Docker context, passes it as the `_env` BuildKit
secret, and deletes the temporary file on exit. It does not read or overwrite
the EC2 `.env`.

`NEXT_PUBLIC_*` values are embedded in the browser bundle at build time. Only
include the build configuration the application already needs; do not put AWS
credentials, database passwords, or other server-only secrets in this secret.
The existing Dockerfile copies the build secret into its builder stage's `.env`;
BuildKit does not make application output or that copied file secret. No build
cache is exported by this workflow.

No AWS access keys or SSH keys are needed. Optional environment reviewers can
control when the deployment job starts.

## AWS configuration

Use the existing GitHub OIDC provider in account `804363746695`, with audience
`sts.amazonaws.com`. A role for this repository needs a maximum session duration
of at least two hours and the following trust condition (the existing API role
can also be extended explicitly for this repository and ECR repository):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::804363746695:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:dwbodine/national-acts-users:environment:production"
        }
      }
    }
  ]
}
```

Attach this policy, replacing `INSTANCE_ID`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "ecr:DescribeRepositories",
        "ecr:ListImages",
        "ecr:DescribeImages",
        "ecr:BatchCheckLayerAvailability",
        "ecr:InitiateLayerUpload",
        "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload",
        "ecr:PutImage",
        "ecr:BatchGetImage"
      ],
      "Resource": "arn:aws:ecr:us-east-1:804363746695:repository/nationalactsvip/nationalactsusers"
    },
    {
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": [
        "arn:aws:ssm:us-east-1::document/AWS-RunShellScript",
        "arn:aws:ec2:us-east-1:804363746695:instance/INSTANCE_ID"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "ssm:GetCommandInvocation",
      "Resource": "*"
    }
  ]
}
```

Enable **IMMUTABLE** tags on the existing Users ECR repository. The workflow
checks this setting, tags images with the Git commit SHA, and deploys the
resolved digest rather than `latest`. Retain previous images for rollback.
A rerun reuses an already published image for that commit, including its
original build-time environment. If build configuration changes, deploy a new
commit to produce a new image.

References: [GitHub OIDC with AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)
and [SSM Run Command](https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command-setting-up.html).

## EC2 prerequisites

- SSM Agent must be running, with access to the SSM endpoints and an instance
  role granting `AmazonSSMManagedInstanceCore` and ECR pull access to the Users
  repository. This is the same EC2 access pattern as the API workflow.
- The deployment user needs Bash, AWS CLI, Docker Compose v2, `flock`, Docker
  access, and write access to `.releases` in the existing Compose directory.
  It must be available through `sudo -H -u USER -- bash -lc`. Shell startup files
  must not replace the instance role with expired AWS credentials.
- That directory must already contain `docker-compose.yml` with service
  `nationalactsusers` and all existing production networks, routing, and runtime
  configuration. The checkout's standalone Compose file is not installed on EC2.
- The GitHub runner builds an x86-64 image; the target EC2 host must be x86-64.

The workflow sends the checked-out `aws/release-users.sh` content through SSM;
no manual installation of a new release script on EC2 is required. SSM runs it
as the configured operator. ECR authentication uses a private temporary Docker
configuration, avoiding changes to the operator's credential helpers.

## Deploy and verify

1. Commit and push these files to the default branch after configuring GitHub
   and AWS.
2. Open **Actions → Deploy Users to EC2 → Run workflow** on that branch.
3. Check validation, image publication, and the remote deployment result. The
   workflow summary includes the image digest, SSM command ID, and final status.

The remote script shares `.releases/deploy.lock` with the API tooling if both
use the same Compose directory. It pulls the new image before replacing only
`nationalactsusers` with `up -d --no-deps --no-build`. It preserves the production
Compose file, volumes, and other services. It then checks HTTP `/` inside the
new container using Node's fetch, retrying for approximately 3.5 minutes.
This verifies local HTTP readiness; it does not test external routing, login,
or API connectivity. Container replacement can briefly interrupt the website.

Each attempt has a `.releases/users-TIMESTAMP-DIGEST/` directory with its image,
status, Compose image override, and previous image override when an existing
container was found. The previous image is retained locally, rather than being
deleted as in `aws/build-users.sh`. On success the current override is also
saved to `.releases/users-compose.yml`. Future manual Compose operations for
Users must include that override, or the base Compose image will be used:

```bash
docker compose -f docker-compose.yml -f .releases/users-compose.yml up -d --no-deps --no-build nationalactsusers
```

If readiness fails, inspect the failed SSM command and release directory.
Automatic rollback is not attempted. To restore the previous locally retained
image, run from the production Compose directory under the deployment user,
using the failed attempt's actual directory:

```bash
release_dir=.releases/users-TIMESTAMP-DIGEST
(
  flock -n 9 || exit 1
  docker compose -f docker-compose.yml -f "$release_dir/previous-compose.yml" up -d --no-deps --no-build --pull never nationalactsusers
  # After checking the restored site's health:
  cp "$release_dir/previous-compose.yml" .releases/users-compose.yml
) 9>.releases/deploy.lock
```

There is no previous image to restore on a first installation. Keep previous
images until the new deployment is verified. Do not run the legacy `latest`
deployment scripts alongside this workflow; they do not use the release lock
or immutable image selection. They remain in the repository for reference.

Do not cancel an active remote deployment casually: stopping an Actions job
does not necessarily stop the SSM command. If monitoring fails, inspect the
printed command ID before retrying. Remote execution has a one-hour timeout;
the workflow monitors for up to 70 minutes to include delivery time. SSM output
is size limited; inspect EC2 for additional diagnostics.

## Local validation

```bash
bash -n aws/release-users.sh
python3 -B -m unittest discover -s .github/scripts -p 'test_*.py'
yarn sass
yarn lint
yarn typecheck
yarn test
yarn build
```
