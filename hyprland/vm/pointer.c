// A virtual mouse for the twin desktop, kept running so the compositor always
// has a pointer (apps never hear from one that comes and goes). Run as
// `pointer FIFO`; each line written to the FIFO is one step:
// m:X,Y | click | rclick | mclick | dbl | down | up | rdown | rup | wheel:N
// (N notches, negative is up)
#include <linux/input-event-codes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>

#include "virtual-pointer.h"

#define WIDTH  2304
#define HEIGHT 1440

static struct zwlr_virtual_pointer_manager_v1* manager;

static void global(void* data, struct wl_registry* registry, uint32_t name, const char* interface, uint32_t version) {
    if (!strcmp(interface, zwlr_virtual_pointer_manager_v1_interface.name))
        manager = wl_registry_bind(registry, name, &zwlr_virtual_pointer_manager_v1_interface, 1);
}

static void gone(void* data, struct wl_registry* registry, uint32_t name) {}

static const struct wl_registry_listener listener = {global, gone};

static uint32_t now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

static struct wl_display*              display;
static struct zwlr_virtual_pointer_v1* pointer;

static void button(uint32_t code, int down) {
    zwlr_virtual_pointer_v1_button(pointer, now(), code, down);
    zwlr_virtual_pointer_v1_frame(pointer);
    wl_display_roundtrip(display);
    usleep(20000);
}

static void press(uint32_t code) {
    button(code, 1);
    button(code, 0);
}

static void run(const char* step) {
    unsigned x, y;
    int      notches;
    if (sscanf(step, "wheel:%d", &notches) == 1) {
        for (int i = 0; i < abs(notches); i++) {
            const int way = notches > 0 ? 1 : -1;
            zwlr_virtual_pointer_v1_axis_source(pointer, WL_POINTER_AXIS_SOURCE_WHEEL);
            zwlr_virtual_pointer_v1_axis_discrete(pointer, now(), WL_POINTER_AXIS_VERTICAL_SCROLL, wl_fixed_from_int(15 * way), way);
            zwlr_virtual_pointer_v1_frame(pointer);
            wl_display_roundtrip(display);
            usleep(15000);
        }
    } else if (sscanf(step, "m:%u,%u", &x, &y) == 2) {
        // A jump alone is a warp, which apps and focus ignore; finish by moving.
        zwlr_virtual_pointer_v1_motion_absolute(pointer, now(), x ? x - 1 : 0, y, WIDTH, HEIGHT);
        zwlr_virtual_pointer_v1_frame(pointer);
        wl_display_roundtrip(display);
        usleep(20000);
        zwlr_virtual_pointer_v1_motion(pointer, now(), wl_fixed_from_int(1), 0);
        zwlr_virtual_pointer_v1_frame(pointer);
    } else if (!strcmp(step, "click"))
        press(BTN_LEFT);
    else if (!strcmp(step, "dbl")) {
        press(BTN_LEFT);
        press(BTN_LEFT);
    } else if (!strcmp(step, "rclick"))
        press(BTN_RIGHT);
    else if (!strcmp(step, "mclick"))
        press(BTN_MIDDLE);
    else if (!strcmp(step, "down"))
        button(BTN_LEFT, 1);
    else if (!strcmp(step, "up"))
        button(BTN_LEFT, 0);
    else if (!strcmp(step, "rdown"))
        button(BTN_RIGHT, 1);
    else if (!strcmp(step, "rup"))
        button(BTN_RIGHT, 0);
    wl_display_roundtrip(display);
}

int main(int argc, char** argv) {
    display = wl_display_connect(NULL);
    if (!display || argc < 2)
        return 1;
    wl_registry_add_listener(wl_display_get_registry(display), &listener, NULL);
    wl_display_roundtrip(display);
    if (!manager)
        return 1;
    pointer = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(manager, NULL);
    wl_display_roundtrip(display);

    for (;;) {
        FILE* fifo = fopen(argv[1], "r");
        if (!fifo)
            return 1;
        char line[64];
        while (fgets(line, sizeof line, fifo)) {
            line[strcspn(line, "\n")] = 0;
            run(line);
        }
        fclose(fifo);
    }
}
