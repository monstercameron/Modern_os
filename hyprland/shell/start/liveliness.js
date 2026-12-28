.pragma library
// How alive a tile can be, from its span and the size of a grid cell: the
// prototype's features/tiles/tileLiveliness.js.

var MIN_FACE_ZOOM = 0.7;

function tierOf(width, height) {
    const area = width * height;
    const short = Math.min(width, height);
    if (area >= 75000 && short >= 210)
        return 3;
    if (area >= 30000 && short >= 90)
        return 2;
    if (area >= 9000 && short >= 70)
        return 1;
    return 0;
}

function resolve(cols, rows, colWidth, rowHeight, gap, zoom) {
    const pixelWidth = cols * colWidth + (cols - 1) * gap;
    const pixelHeight = rows * rowHeight + (rows - 1) * gap;
    const ratio = cols / rows;
    const shape = ratio > 1.35 ? "wide" : ratio < 0.75 ? "tall" : "square";
    const tier = tierOf(pixelWidth, pixelHeight);
    const layout = tier < 2 ? "none" : shape === "wide" ? "horizontal-strip" : shape === "tall" ? "vertical-stack"
        : tier === 3 ? "toolbar" : "icon-pill";
    const faceZoom = Math.max(zoom, MIN_FACE_ZOOM);
    const padding = Math.round(12 * zoom);
    const localWidth = (pixelWidth - 2 * padding) / faceZoom;
    const localHeight = (pixelHeight - 2 * padding) / faceZoom;
    let maxControls = 0;
    if (tier === 3)
        maxControls = 4;
    else if (tier === 2)
        maxControls = shape === "square" || (localWidth < 200 && shape === "wide") ? 2 : 4;
    const cornerMenu = tier > 0 && pixelWidth >= 120;
    const barRoom = cornerMenu ? pixelWidth - 24 : 0;
    const barFits = taken => Math.max(0, Math.min(5, Math.floor((barRoom - taken - 4) / 22)));
    return {
        pixelWidth: pixelWidth,
        pixelHeight: pixelHeight,
        shape: shape,
        tier: tier,
        layout: layout,
        faceZoom: faceZoom,
        padding: padding,
        localWidth: localWidth,
        localHeight: localHeight,
        maxControls: maxControls,
        cornerMenu: cornerMenu,
        buttons: barFits(0),
        buttonsBesidePicker: barFits(30),
        caption: tier >= 2 && (pixelHeight >= 180 || pixelWidth >= 330),
        place: pixelWidth >= 260 ? "top" : tier >= 2 ? "middle" : "bottom"
    };
}
