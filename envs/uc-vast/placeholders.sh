# Stand-ins for the VAST cluster's connection, so `just env-render uc-vast`
# renders without a cluster. They show up in plan.json, LAYOUT.md, and the
# diagram; a reader replaces them by following README.md, whose scripts save the
# real ones in secrets.env before they re-render.
VAST_S3_ENDPOINT=https://vast-tenant-vip.example.com
VAST_S3_ACCESS_KEY_ID=replace-me
VAST_S3_SECRET_ACCESS_KEY=replace-me
VAST_S3_ROLE_ARN=arn:aws:iam::123456789012:role/uc-lake
