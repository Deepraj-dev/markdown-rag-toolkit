# Atlas runner

## Retries

Atlas retries twice. It waits 30 seconds before the first retry and 60 seconds before the second. It retries transient failures only.

## Timeouts

Jobs time out after 15 minutes. Timed-out jobs require a manual restart.
