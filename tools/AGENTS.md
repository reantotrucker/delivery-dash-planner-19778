# Printing architecture
- Stock 360 labels use the service-only company-scoped `label-print` queue and an outbound Windows agent with hashed, revocable credentials; atomic claims are never automatically reclaimed, to prevent duplicate physical labels.
- The agent uses the installed Windows driver, not a guessed printer language; a durable local sentinel is written before spooling, so recovery acknowledges uncertainty instead of printing again.
