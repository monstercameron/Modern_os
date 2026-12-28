# The fallback lock screen. make OUT=folder
OUT ?= .
XML := $(shell pkg-config --variable=pkgdatadir wayland-protocols)/staging/ext-session-lock/ext-session-lock-v1.xml
LIBS := $(shell pkg-config --cflags --libs wayland-client cairo xkbcommon) -lpam

$(OUT)/modern-lock: modern-lock.c
	mkdir -p $(OUT)/lock-protocol
	wayland-scanner client-header $(XML) $(OUT)/lock-protocol/ext-session-lock-v1.h
	wayland-scanner private-code $(XML) $(OUT)/lock-protocol/ext-session-lock-v1.c
	$(CC) -O2 -Wall -Wno-unused-parameter -I$(OUT)/lock-protocol -o $@.new modern-lock.c $(OUT)/lock-protocol/ext-session-lock-v1.c $(LIBS)
	mv $@.new $@
