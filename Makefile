# Mystic Myopia, one repo, several instances.
#   make test INSTANCE=truck        make cf-prod INSTANCE=midwinter        make local-dev INSTANCE=midwinter
# Any target from core/Makefile works: run `make help INSTANCE=truck` to list them.
INSTANCE ?= midwinter
PI_NAME_truck := Truck Pi
PI_NAME_midwinter := Table Pi
.DEFAULT_GOAL := help-root
.PHONY: help-root prepare check-all

help-root:
	@echo "Instances: $$(ls instances | tr '\n' ' ')"
	@echo "Usage: make <target> INSTANCE=<name>   (default INSTANCE=$(INSTANCE))"
	@echo "       make check-all                  typecheck + tests for every instance"
	@echo "Targets come from core/Makefile; try: make help INSTANCE=$(INSTANCE)"

prepare:
	@node scripts/instance.mjs $(INSTANCE)

check-all:
	@for i in $$(ls instances); do echo "=== $$i"; $(MAKE) --no-print-directory typecheck test INSTANCE=$$i || exit 1; done

Makefile: ;

%: prepare
	@$(MAKE) --no-print-directory -C build/$(INSTANCE) PI_NAME="$(PI_NAME_$(INSTANCE))" $@
