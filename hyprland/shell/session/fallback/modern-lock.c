// The fallback lock screen, for when the usual one (../lock) cannot start. A
// plain ext-session-lock client: no Quickshell, no Qt, no theme, nothing shared
// with the shell. Run by ../lock.sh.
//   modern-lock FLAG PAMDIR
// Writes FLAG.secure once the screen is covered; removes both when unlocked.
#define _GNU_SOURCE
#include <cairo/cairo.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pwd.h>
#include <security/pam_appl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include <xkbcommon/xkbcommon.h>

#include "ext-session-lock-v1.h"

struct output {
    struct wl_output *wl;
    struct wl_surface *surface;
    struct ext_session_lock_surface_v1 *lock_surface;
    uint32_t name;
    int scale, width, height;
    struct output *next;
};

static struct wl_display *display;
static struct wl_compositor *compositor;
static struct wl_shm *shm;
static struct wl_seat *seat;
static struct wl_keyboard *keyboard;
static struct ext_session_lock_manager_v1 *manager;
static struct ext_session_lock_v1 *lock;
static struct output *outputs;
static struct xkb_context *xkb;
static struct xkb_keymap *keymap;
static struct xkb_state *state;

static const char *flag, *pam_dir;
static char password[512];
static size_t length;
static const char *message = "";
static int locked, done;

static void release(void *data, struct wl_buffer *buffer) {
    wl_buffer_destroy(buffer);
}
static const struct wl_buffer_listener buffer_listener = { release };

static void centred(cairo_t *cr, const char *text, double x, double y, double size, double grey) {
    cairo_text_extents_t e;
    cairo_set_font_size(cr, size);
    cairo_text_extents(cr, text, &e);
    cairo_set_source_rgb(cr, grey, grey, grey);
    cairo_move_to(cr, x - e.width / 2 - e.x_bearing, y);
    cairo_show_text(cr, text);
}

static void draw(struct output *o) {
    if (!o->width || !o->height)
        return;
    int w = o->width * o->scale, h = o->height * o->scale, stride = w * 4;
    size_t size = (size_t)stride * h;
    int fd = memfd_create("modern-lock", MFD_CLOEXEC);
    if (fd < 0 || ftruncate(fd, size) < 0)
        exit(1);
    unsigned char *pixels = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    if (pixels == MAP_FAILED)
        exit(1);

    cairo_surface_t *image = cairo_image_surface_create_for_data(pixels, CAIRO_FORMAT_ARGB32, w, h, stride);
    cairo_t *cr = cairo_create(image);
    cairo_scale(cr, o->scale, o->scale);
    cairo_set_source_rgb(cr, 0.10, 0.10, 0.10);
    cairo_paint(cr);
    cairo_select_font_face(cr, "sans-serif", CAIRO_FONT_SLANT_NORMAL, CAIRO_FONT_WEIGHT_NORMAL);

    double cx = o->width / 2.0, cy = o->height / 2.0;
    char clock[16];
    time_t now = time(NULL);
    strftime(clock, sizeof clock, "%H:%M", localtime(&now));
    centred(cr, clock, cx, cy - 110, 72, 0.88);
    centred(cr, "Locked", cx, cy - 50, 18, 0.88);
    centred(cr, "The usual lock screen could not start. Type your password and press Enter.", cx, cy - 24, 13, 0.60);

    cairo_set_source_rgb(cr, 0.18, 0.18, 0.19);
    cairo_rectangle(cr, cx - 160, cy, 320, 36);
    cairo_fill_preserve(cr);
    cairo_set_source_rgb(cr, 0.38, 0.65, 0.98);
    cairo_set_line_width(cr, 2);
    cairo_stroke(cr);
    int characters = 0;
    for (size_t i = 0; i < length; i++)
        if ((password[i] & 0xc0) != 0x80)
            characters++;
    cairo_set_source_rgb(cr, 0.88, 0.88, 0.88);
    for (int i = 0; i < characters && i < 28; i++) {
        cairo_arc(cr, cx - 144 + i * 10.5, cy + 18, 3.5, 0, 6.2832);
        cairo_fill(cr);
    }
    centred(cr, message, cx, cy + 62, 12, 0.75);

    cairo_destroy(cr);
    cairo_surface_destroy(image);
    munmap(pixels, size);

    struct wl_shm_pool *pool = wl_shm_create_pool(shm, fd, size);
    struct wl_buffer *buffer = wl_shm_pool_create_buffer(pool, 0, w, h, stride, WL_SHM_FORMAT_ARGB8888);
    wl_shm_pool_destroy(pool);
    close(fd);
    wl_buffer_add_listener(buffer, &buffer_listener, NULL);
    wl_surface_set_buffer_scale(o->surface, o->scale);
    wl_surface_attach(o->surface, buffer, 0, 0);
    wl_surface_damage(o->surface, 0, 0, o->width, o->height);
    wl_surface_commit(o->surface);
}

static void redraw(void) {
    for (struct output *o = outputs; o; o = o->next)
        draw(o);
}

static void configure(void *data, struct ext_session_lock_surface_v1 *ls, uint32_t serial, uint32_t width, uint32_t height) {
    struct output *o = data;
    o->width = width;
    o->height = height;
    ext_session_lock_surface_v1_ack_configure(ls, serial);
    draw(o);
}
static const struct ext_session_lock_surface_v1_listener surface_listener = { configure };

static void cover(struct output *o) {
    if (!lock || o->surface)
        return;
    o->surface = wl_compositor_create_surface(compositor);
    o->lock_surface = ext_session_lock_v1_get_lock_surface(lock, o->surface, o->wl);
    ext_session_lock_surface_v1_add_listener(o->lock_surface, &surface_listener, o);
}

static void marker(int create) {
    char path[4096];
    snprintf(path, sizeof path, "%s.secure", flag);
    if (create) {
        int fd = open(path, O_WRONLY | O_CREAT | O_CLOEXEC, 0600);
        if (fd >= 0)
            close(fd);
    } else {
        unlink(flag);
        unlink(path);
    }
}

static void on_locked(void *data, struct ext_session_lock_v1 *l) {
    locked = 1;
    marker(1);
}
static void on_finished(void *data, struct ext_session_lock_v1 *l) {
    fputs("modern-lock: the compositor refused or ended the lock\n", stderr);
    exit(1);
}
static const struct ext_session_lock_v1_listener lock_listener = { on_locked, on_finished };

static int converse(int count, const struct pam_message **in, struct pam_response **out, void *data) {
    struct pam_response *replies = calloc(count, sizeof *replies);
    if (!replies)
        return PAM_BUF_ERR;
    for (int i = 0; i < count; i++)
        if (in[i]->msg_style == PAM_PROMPT_ECHO_OFF || in[i]->msg_style == PAM_PROMPT_ECHO_ON)
            replies[i].resp = strdup(password);
    *out = replies;
    return PAM_SUCCESS;
}

static int check(void) {
    struct passwd *user = getpwuid(getuid());
    if (!user)
        return 0;
    struct pam_conv conv = { converse, NULL };
    pam_handle_t *pam = NULL;
    char own[4096];
    snprintf(own, sizeof own, "%s/lock", pam_dir);
    // Without its own file, the system's login service.
    int result = access(own, R_OK) == 0 ? pam_start_confdir("lock", user->pw_name, &conv, pam_dir, &pam)
                                        : pam_start("login", user->pw_name, &conv, &pam);
    if (result == PAM_SUCCESS)
        result = pam_authenticate(pam, 0);
    if (result == PAM_SUCCESS)
        result = pam_acct_mgmt(pam, 0);
    if (pam)
        pam_end(pam, result);
    return result == PAM_SUCCESS;
}

static void clear(void) {
    explicit_bzero(password, sizeof password);
    length = 0;
}

static void submit(void) {
    if (!length || !locked)
        return;
    message = "Checking…";
    redraw();
    wl_display_flush(display);
    int good = check();
    clear();
    if (!good) {
        message = "Wrong password.";
        return;
    }
    // Uncovered first, then forgotten: dying in between locks again.
    ext_session_lock_v1_unlock_and_destroy(lock);
    wl_display_roundtrip(display);
    marker(0);
    done = 1;
}

static void keymap_event(void *data, struct wl_keyboard *k, uint32_t format, int32_t fd, uint32_t size) {
    char *text = mmap(NULL, size, PROT_READ, MAP_PRIVATE, fd, 0);
    if (text != MAP_FAILED) {
        xkb_state_unref(state);
        xkb_keymap_unref(keymap);
        keymap = xkb_keymap_new_from_string(xkb, text, XKB_KEYMAP_FORMAT_TEXT_V1, XKB_KEYMAP_COMPILE_NO_FLAGS);
        state = keymap ? xkb_state_new(keymap) : NULL;
        munmap(text, size);
    }
    close(fd);
}

static void key(void *data, struct wl_keyboard *k, uint32_t serial, uint32_t time_, uint32_t code, uint32_t pressed) {
    if (!state || pressed != WL_KEYBOARD_KEY_STATE_PRESSED || done)
        return;
    xkb_keysym_t sym = xkb_state_key_get_one_sym(state, code + 8);
    int ctrl = xkb_state_mod_name_is_active(state, XKB_MOD_NAME_CTRL, XKB_STATE_MODS_EFFECTIVE) > 0;
    message = "";
    if (sym == XKB_KEY_Return || sym == XKB_KEY_KP_Enter) {
        submit();
    } else if (sym == XKB_KEY_Escape || (ctrl && (sym == XKB_KEY_u || sym == XKB_KEY_BackSpace))) {
        clear();
    } else if (sym == XKB_KEY_BackSpace) {
        while (length && (password[length - 1] & 0xc0) == 0x80)
            password[--length] = 0;
        if (length)
            password[--length] = 0;
    } else if (!ctrl) {
        char utf8[16];
        int n = xkb_state_key_get_utf8(state, code + 8, utf8, sizeof utf8);
        if (n > 0 && (unsigned char)utf8[0] >= 0x20 && utf8[0] != 0x7f && length + n < sizeof password) {
            memcpy(password + length, utf8, n);
            length += n;
        }
        explicit_bzero(utf8, sizeof utf8);
    }
    if (!done)
        redraw();
}

static void modifiers(void *data, struct wl_keyboard *k, uint32_t serial, uint32_t depressed, uint32_t latched, uint32_t locked_, uint32_t group) {
    if (state)
        xkb_state_update_mask(state, depressed, latched, locked_, 0, 0, group);
}
static void enter(void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *f, struct wl_array *keys) {}
static void leave(void *d, struct wl_keyboard *k, uint32_t s, struct wl_surface *f) {}
static void repeat(void *d, struct wl_keyboard *k, int32_t rate, int32_t delay) {}
static const struct wl_keyboard_listener keyboard_listener = { keymap_event, enter, leave, key, modifiers, repeat };

static void capabilities(void *data, struct wl_seat *s, uint32_t caps) {
    if ((caps & WL_SEAT_CAPABILITY_KEYBOARD) && !keyboard) {
        keyboard = wl_seat_get_keyboard(s);
        wl_keyboard_add_listener(keyboard, &keyboard_listener, NULL);
    } else if (!(caps & WL_SEAT_CAPABILITY_KEYBOARD) && keyboard) {
        wl_keyboard_destroy(keyboard);
        keyboard = NULL;
    }
}
static void seat_name(void *data, struct wl_seat *s, const char *name) {}
static const struct wl_seat_listener seat_listener = { capabilities, seat_name };

static void geometry(void *d, struct wl_output *o, int32_t x, int32_t y, int32_t pw, int32_t ph, int32_t sub, const char *make, const char *model, int32_t t) {}
static void mode(void *d, struct wl_output *o, uint32_t flags, int32_t w, int32_t h, int32_t refresh) {}
static void output_done(void *data, struct wl_output *o) {}
static void scale(void *data, struct wl_output *wl, int32_t factor) {
    struct output *o = data;
    o->scale = factor;
    if (o->surface)
        draw(o);
}
static const struct wl_output_listener output_listener = { geometry, mode, output_done, scale };

static void global(void *data, struct wl_registry *r, uint32_t name, const char *interface, uint32_t version) {
    if (!strcmp(interface, wl_compositor_interface.name)) {
        compositor = wl_registry_bind(r, name, &wl_compositor_interface, 4);
    } else if (!strcmp(interface, wl_shm_interface.name)) {
        shm = wl_registry_bind(r, name, &wl_shm_interface, 1);
    } else if (!strcmp(interface, wl_seat_interface.name) && !seat) {
        seat = wl_registry_bind(r, name, &wl_seat_interface, version < 5 ? version : 5);
        wl_seat_add_listener(seat, &seat_listener, NULL);
    } else if (!strcmp(interface, ext_session_lock_manager_v1_interface.name)) {
        manager = wl_registry_bind(r, name, &ext_session_lock_manager_v1_interface, 1);
    } else if (!strcmp(interface, wl_output_interface.name)) {
        struct output *o = calloc(1, sizeof *o);
        if (!o)
            return;
        o->name = name;
        o->scale = 1;
        o->wl = wl_registry_bind(r, name, &wl_output_interface, version < 2 ? version : 2);
        wl_output_add_listener(o->wl, &output_listener, o);
        o->next = outputs;
        outputs = o;
        cover(o);
    }
}

static void global_remove(void *data, struct wl_registry *r, uint32_t name) {
    for (struct output **at = &outputs; *at; at = &(*at)->next) {
        struct output *o = *at;
        if (o->name != name)
            continue;
        if (o->lock_surface)
            ext_session_lock_surface_v1_destroy(o->lock_surface);
        if (o->surface)
            wl_surface_destroy(o->surface);
        wl_output_destroy(o->wl);
        *at = o->next;
        free(o);
        return;
    }
}
static const struct wl_registry_listener registry_listener = { global, global_remove };

int main(int argc, char **argv) {
    if (argc != 3) {
        fputs("usage: modern-lock FLAG PAMDIR\n", stderr);
        return 2;
    }
    flag = argv[1];
    pam_dir = argv[2];
    prctl(PR_SET_DUMPABLE, 0); // no core dump with a password in it
    xkb = xkb_context_new(XKB_CONTEXT_NO_FLAGS);
    display = wl_display_connect(NULL);
    if (!display || !xkb) {
        fputs("modern-lock: no display\n", stderr);
        return 1;
    }
    struct wl_registry *registry = wl_display_get_registry(display);
    wl_registry_add_listener(registry, &registry_listener, NULL);
    wl_display_roundtrip(display);
    if (!compositor || !shm || !manager) {
        fputs("modern-lock: the compositor cannot lock\n", stderr);
        return 1;
    }
    lock = ext_session_lock_manager_v1_lock(manager);
    ext_session_lock_v1_add_listener(lock, &lock_listener, NULL);
    for (struct output *o = outputs; o; o = o->next)
        cover(o);

    time_t minute = 0;
    while (!done) {
        while (wl_display_prepare_read(display) != 0)
            wl_display_dispatch_pending(display);
        wl_display_flush(display);
        struct pollfd fd = { wl_display_get_fd(display), POLLIN, 0 };
        if (poll(&fd, 1, 1000) > 0) {
            if (wl_display_read_events(display) < 0)
                return 1;
        } else {
            wl_display_cancel_read(display);
        }
        if (wl_display_dispatch_pending(display) < 0)
            return 1;
        if (!done && time(NULL) / 60 != minute) {
            minute = time(NULL) / 60;
            redraw();
        }
    }
    return 0;
}
