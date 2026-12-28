# The window frame plugin. Build it for the running Hyprland, on the machine
# that runs it:  make -C shell/plugin
# Rebuild after every Hyprland update; an old build refuses to load.

OUT ?= $(or $(XDG_CACHE_HOME),$(HOME)/.cache)/modern-shell
SRC := main.cpp frame.cpp stack.cpp draw.cpp present.cpp
PKGS := hyprland pixman-1 libdrm pangocairo cairo librsvg-2.0 wayland-server

all: $(OUT)/modern.so

# Written aside first: replacing a loaded library in place would crash Hyprland.
$(OUT)/modern.so: $(SRC) modern.hpp paint.hpp
	mkdir -p $(OUT)
	$(CXX) -shared -fPIC --no-gnu-unique -std=c++2b -O2 -g -Wall -Wno-unused-parameter \
		$(shell pkg-config --cflags $(PKGS)) $(SRC) -o $@.new $(shell pkg-config --libs librsvg-2.0 cairo)
	mv -f $@.new $@

clean:
	rm -f $(OUT)/modern.so

.PHONY: all clean
