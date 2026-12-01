# Runner configuration

The Atlas runner processes jobs submitted by workspace members.

## Concurrency

A workspace can run up to four jobs at once by default. Additional jobs stay queued in submission order.

## Retries

The runner retries transient failures twice, waiting 30 seconds before the first retry and 60 seconds before the second. Validation failures are never retried.

## Runtime limits

Standard jobs time out after 15 minutes. A workspace administrator can raise the limit to 30 minutes.
