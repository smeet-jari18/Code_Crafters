/* ==========================================================================
   BriefReady — Inline SVG Icon Library (Zero External Dependencies)
   Matches Editorial Stationery thin-stroke 20px icon specification
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  var PATHS = {
    check_circle: '<circle cx="12" cy="12" r="9.25"/><path d="m8.6 12.2 2.2 2.2 4.6-4.8"/>',
    warning: '<path d="M10.45 4.28a1.78 1.78 0 0 1 3.1 0l7.6 13.47A1.75 1.75 0 0 1 19.62 20H4.38a1.75 1.75 0 0 1-1.53-2.25l7.6-13.47Z"/><path d="M12 9.5v4.2"/><circle cx="12" cy="16.5" r=".7" fill="currentColor" stroke="none"/>',
    cancel: '<circle cx="12" cy="12" r="9.25"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>',
    error: '<circle cx="12" cy="12" r="9.25"/><path d="M12 8v5"/><circle cx="12" cy="16.2" r=".75" fill="currentColor" stroke="none"/>',
    info: '<circle cx="12" cy="12" r="9.25"/><path d="M12 11.2v4.8"/><circle cx="12" cy="8.2" r=".75" fill="currentColor" stroke="none"/>',
    help: '<circle cx="12" cy="12" r="9.25"/><path d="M9.6 9.5a2.4 2.4 0 1 1 3.7 2c-.8.5-1.3 1.1-1.3 2"/><circle cx="12" cy="16.5" r=".7" fill="currentColor" stroke="none"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    add_circle: '<circle cx="12" cy="12" r="9.25"/><path d="M12 8.2v7.6M8.2 12h7.6"/>',
    check: '<path d="m5 12.6 4.5 4.5L19 7.6"/>',
    close: '<path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5"/>',
    edit_note: '<path d="M4 6h12M4 10h10M4 14h6"/><path d="m14.8 18.8 4.4-4.4a1.2 1.2 0 0 0-1.7-1.7l-4.4 4.4-.5 2.2 2.2-.5Z"/>',
    edit: '<path d="m15.6 5.6 2.8 2.8M5 19l1-4.1L16.3 4.6a1.5 1.5 0 0 1 2.1 0l1 1a1.5 1.5 0 0 1 0 2.1L9.1 18 5 19Z"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.2-5.7L3.5 8.5"/><path d="M3.5 4.2v4.3h4.3"/><path d="M12 7.8v4.5l3 1.8"/>',
    radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><path d="M12 12 18.3 5.7"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a1.8 1.8 0 0 1-2.55 2.55l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a1.8 1.8 0 0 1-3.6 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a1.8 1.8 0 1 1-2.55-2.55l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a1.8 1.8 0 0 1 0-3.6h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a1.8 1.8 0 1 1 2.55-2.55l.06.06a1.65 1.65 0 0 0 1.82.33h.02a1.65 1.65 0 0 0 .98-1.51V3a1.8 1.8 0 0 1 3.6 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a1.8 1.8 0 1 1 2.55 2.55l-.06.06a1.65 1.65 0 0 0-.33 1.82v.02a1.65 1.65 0 0 0 1.51.98H21a1.8 1.8 0 0 1 0 3.6h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    arrow_back: '<path d="M19 12H5.5M11 6.5 5.5 12 11 17.5"/>',
    arrow_forward: '<path d="M5 12h13.5M13 6.5 18.5 12 13 17.5"/>',
    arrow_outward: '<path d="M7 17 17 7M9 7h8v8"/>',
    chevron_right: '<path d="m9.5 6.5 5.5 5.5-5.5 5.5"/>',
    chevron_down: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
    chevron_up: '<path d="m6.5 14.5 5.5-5.5 5.5 5.5"/>',
    content_paste: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/><path d="M9 5h6"/>',
    upload_file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M12 17v-6M9.5 13.5 12 11l2.5 2.5"/>',
    content_copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.8A1.8 1.8 0 0 1 3 13.2V4.8A1.8 1.8 0 0 1 4.8 3h8.4A1.8 1.8 0 0 1 15 4.8V5"/>',
    code: '<path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6H7v-6Z"/><circle cx="17" cy="12" r=".7" fill="currentColor" stroke="none"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.6.2l2.6-2.6a4 4 0 0 0-5.7-5.7L11 6.9"/><path d="M14 10.5a4 4 0 0 0-5.6-.2L5.8 12.9a4 4 0 0 0 5.7 5.7L13 17.1"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    visibility: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    visibility_off: '<path d="M3 3l18 18"/><path d="M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8"/><path d="M6.5 6.7C4 8.4 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9.7 9.7 0 0 0 5-1.4"/><path d="M9.7 5.7A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a15 15 0 0 1-2.5 3.4"/>',
    storefront: '<path d="M4 9.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19V9.5"/><path d="M3 9.5 5 4.5h14l2 5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 9.5Z"/><path d="M9.5 20.5v-5.5h5v5.5"/>',
    draw: '<path d="M4 20h4.5L19 9.5a2.1 2.1 0 0 0-3-3L5.5 17 4 20Z"/><path d="m14 8.5 3 3"/><path d="M4 11c1.5-2 3.5-2 5 0"/>',
    article: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8.5 8.5h7M8.5 12.2h7M8.5 15.8h4.5"/>',
    verified: '<path d="m12 3 2.4 1.6 2.9-.2 1.1 2.7 2.4 1.7-.7 2.8.7 2.8-2.4 1.7-1.1 2.7-2.9-.2L12 21l-2.4-1.6-2.9.2-1.1-2.7-2.4-1.7.7-2.8-.7-2.8 2.4-1.7 1.1-2.7 2.9.2L12 3Z"/><path d="m9.2 12.2 2 2 3.8-4"/>',
    schedule: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3.2 2"/>',
    undo: '<path d="M8.5 7 4 11.5 8.5 16"/><path d="M4.5 11.5H14a5 5 0 0 1 0 10h-2"/>',
    redo: '<path d="M15.5 7 20 11.5 15.5 16"/><path d="M19.5 11.5H10a5 5 0 0 0 0 10h2"/>',
    format_list_bulleted: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.8" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4.8" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.8" cy="18" r="1" fill="currentColor" stroke="none"/>',
    format_list_numbered: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 6h1.5v4M4 10h3M4 14h2.5l-2.5 3h2.8" stroke-width="1.4"/>',
    checklist: '<path d="m4 7 1.7 1.7L8.5 5.8M4 12.5l1.7 1.7 2.8-2.9M4 18l1.7 1.7 2.8-2.9"/><path d="M11.5 7.5h8.5M11.5 13h8.5M11.5 18.5h8.5"/>',
    bookmark: '<path d="M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-3.6L5.5 20V5.5a1 1 0 0 1 1-1Z"/>',
    bookmark_filled: '<path d="M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-3.6L5.5 20V5.5a1 1 0 0 1 1-1Z" fill="currentColor"/>',
    send: '<path d="M20.5 4.5 10.5 14.5"/><path d="m20.5 4.5-6.2 15.8-3.8-5.8-6-3.5L20.5 4.5Z"/>',
    chat_bubble: '<path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16H9.5L5 19.5V16H7a2.5 2.5 0 0 1-2.5-2.5v-7Z"/>',
    delete: '<path d="M4.5 7h15"/><path d="M9.5 7V4.8a.8.8 0 0 1 .8-.8h3.4a.8.8 0 0 1 .8.8V7"/><path d="M6.8 7l.8 12.2a1.5 1.5 0 0 0 1.5 1.3h5.8a1.5 1.5 0 0 0 1.5-1.3L17.2 7"/><path d="M10.2 11v5.5M13.8 11v5.5"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
    share_export: '<path d="M12 15V4.5M8 8.5l4-4 4 4"/><path d="M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/>',
    install_desktop: '<rect x="3.5" y="4.5" width="17" height="12" rx="1.8"/><path d="M8.5 20h7M12 16.5V20"/><path d="M12 8v5M9.5 10.8 12 13.2l2.5-2.4"/>',
    wifi_off: '<path d="M3 3l18 18"/><path d="M16.7 11a9 9 0 0 1 2.5 1.6M4.8 12.6a9.5 9.5 0 0 1 4.2-2.2M8.4 15.8a5 5 0 0 1 5.6-.8"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.2a2.3 2.3 0 0 0 1.6-3.9 2.2 2.2 0 0 1 1.5-3.8H18a3 3 0 0 0 3-3A7.3 7.3 0 0 0 12 3Z"/><circle cx="8" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="8.2" cy="14.5" r="1" fill="currentColor" stroke="none"/>',
    balance: '<path d="M12 4v16M7 20h10M5 8h14"/><path d="m5 8-2.5 5.2a2.6 2.6 0 0 0 5 0L5 8ZM19 8l-2.5 5.2a2.6 2.6 0 0 0 5 0L19 8Z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    auto_awesome: '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z M19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14z M5 15l.9 2.1L8 18l-2.1.9L5 21l-.9-2.1L2 18l2.1-.9L5 15z"/>',
    logout: '<path d="M10 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/><path d="M15 16l4-4-4-4M19 12H9"/>',
    download: '<path d="M12 4.5V15M8 11.2 12 15.2l4-4"/><path d="M5 17v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',
    frames: '<rect x="3.5" y="5" width="12" height="10" rx="1.8"/><path d="M8.5 19h10a2 2 0 0 0 2-2V9"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.2-4.8L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.2 4.8L20 16"/><path d="M20 20v-4h-4"/>'
  };

  NS.icon = function icon(name, sizeClass, extraClass) {
    var inner = PATHS[name] || PATHS.info;
    var cls = 'icon';
    if (sizeClass) cls += ' ' + sizeClass;
    if (extraClass) cls += ' ' + extraClass;
    return '<span class="' + cls + '" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">' +
      inner +
      '</svg></span>';
  };
})(window);
