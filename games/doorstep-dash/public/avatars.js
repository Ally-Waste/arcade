// The animal faces a player picks on their phone after typing their name (Fern, 11 Nov 2026). The phone shows them to
// pick from; the big screen shows each player's face in a circle, with their name under it. Flat shapes on a 100 x 100
// square, sized to fill a round frame. Loaded by index.html and by play/index.html, so both draw the same faces.
// Raccoon comes first: it's the crew's own animal, and the face anyone gets who hasn't picked (a keyboard player).
window.AVATARS = [
  {id:'raccoon', name:'Raccoon', svg:`<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M18 34 L27 9 L45 25Z" fill="#6f7378"/><path d="M82 34 L73 9 L55 25Z" fill="#6f7378"/>
    <path d="M24 28 L28 15 L38 24Z" fill="#2f3236"/><path d="M76 28 L72 15 L62 24Z" fill="#2f3236"/>
    <ellipse cx="50" cy="56" rx="37" ry="32" fill="#9a9ea3"/>
    <path d="M50 25 L43 42 L57 42Z" fill="#4a4d52"/>
    <path d="M13 54 Q30 39 50 51 Q70 39 87 54 Q73 66 58 60 Q50 56 42 60 Q27 66 13 54Z" fill="#2f3236"/>
    <circle cx="34" cy="53" r="4.6" fill="#fff"/><circle cx="34" cy="53" r="2.6" fill="#1b1d20"/>
    <circle cx="66" cy="53" r="4.6" fill="#fff"/><circle cx="66" cy="53" r="2.6" fill="#1b1d20"/>
    <ellipse cx="50" cy="73" rx="17" ry="13" fill="#eef0f2"/>
    <ellipse cx="50" cy="66" rx="5.2" ry="3.7" fill="#1b1d20"/>
    <path d="M45 75 Q50 79 55 75" stroke="#1b1d20" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`},
  {id:'fox', name:'Fox', svg:`<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M15 42 L23 7 L46 29Z" fill="#e2762b"/><path d="M85 42 L77 7 L54 29Z" fill="#e2762b"/>
    <path d="M22 33 L25 15 L37 28Z" fill="#3a2a22"/><path d="M78 33 L75 15 L63 28Z" fill="#3a2a22"/>
    <path d="M11 46 Q13 27 50 25 Q87 27 89 46 Q87 68 50 92 Q13 68 11 46Z" fill="#ee8434"/>
    <path d="M13 52 Q30 57 44 73 Q49 84 50 92 Q20 74 13 52Z" fill="#fff6ea"/><path d="M87 52 Q70 57 56 73 Q51 84 50 92 Q80 74 87 52Z" fill="#fff6ea"/>
    <ellipse cx="35" cy="50" rx="3.7" ry="4.7" fill="#1b1d20"/><ellipse cx="65" cy="50" rx="3.7" ry="4.7" fill="#1b1d20"/>
    <ellipse cx="50" cy="85" rx="5.2" ry="3.7" fill="#1b1d20"/></svg>`},
  {id:'bunny', name:'Bunny', svg:`<svg viewBox="0 0 100 100" aria-hidden="true">
    <ellipse cx="36" cy="23" rx="9.5" ry="22" fill="#e6e0d7"/><ellipse cx="36" cy="25" rx="4.6" ry="16" fill="#f3b8c4"/>
    <ellipse cx="64" cy="23" rx="9.5" ry="22" fill="#e6e0d7"/><ellipse cx="64" cy="25" rx="4.6" ry="16" fill="#f3b8c4"/>
    <ellipse cx="50" cy="63" rx="33" ry="28" fill="#f2eee8"/>
    <circle cx="29" cy="71" r="5.5" fill="#f6c9d1"/><circle cx="71" cy="71" r="5.5" fill="#f6c9d1"/>
    <circle cx="38" cy="59" r="3.9" fill="#1b1d20"/><circle cx="62" cy="59" r="3.9" fill="#1b1d20"/>
    <path d="M45.5 67 L54.5 67 L50 72Z" fill="#e88a9c"/>
    <path d="M50 72 L50 76 M50 76 Q46 80 43 77 M50 76 Q54 80 57 77" stroke="#7a6a64" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>`},
  {id:'bear', name:'Bear', svg:`<svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="23" cy="27" r="13" fill="#8a5a36"/><circle cx="23" cy="27" r="6.5" fill="#c9966a"/>
    <circle cx="77" cy="27" r="13" fill="#8a5a36"/><circle cx="77" cy="27" r="6.5" fill="#c9966a"/>
    <circle cx="50" cy="57" r="35" fill="#9b6640"/>
    <ellipse cx="50" cy="70" rx="17" ry="13" fill="#e2c39e"/>
    <circle cx="36" cy="51" r="3.9" fill="#1b1d20"/><circle cx="64" cy="51" r="3.9" fill="#1b1d20"/>
    <ellipse cx="50" cy="63" rx="6.2" ry="4.3" fill="#2a1d16"/>
    <path d="M45 72 Q50 76 55 72" stroke="#2a1d16" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`},
  {id:'owl', name:'Owl', svg:`<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M15 32 L25 13 L37 27 Q50 21 63 27 L75 13 L85 32 Q92 62 50 92 Q8 62 15 32Z" fill="#a0784a"/>
    <circle cx="36" cy="49" r="15" fill="#f3e6cf"/><circle cx="64" cy="49" r="15" fill="#f3e6cf"/>
    <circle cx="36" cy="49" r="7.5" fill="#e8b923"/><circle cx="36" cy="49" r="4.2" fill="#1b1d20"/>
    <circle cx="64" cy="49" r="7.5" fill="#e8b923"/><circle cx="64" cy="49" r="4.2" fill="#1b1d20"/>
    <path d="M45.5 61 L54.5 61 L50 71Z" fill="#e2762b"/>
    <path d="M37 79 q4 4 8 0 M55 79 q4 4 8 0" stroke="#7a5634" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`},
  {id:'frog', name:'Frog', svg:`<svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="30" cy="34" r="15" fill="#7eb141"/><circle cx="70" cy="34" r="15" fill="#7eb141"/>
    <ellipse cx="50" cy="62" rx="39" ry="28" fill="#7eb141"/>
    <ellipse cx="50" cy="77" rx="25" ry="12" fill="#ddeccb"/>
    <circle cx="30" cy="33" r="9" fill="#fff"/><circle cx="30" cy="34" r="4.8" fill="#1b1d20"/>
    <circle cx="70" cy="33" r="9" fill="#fff"/><circle cx="70" cy="34" r="4.8" fill="#1b1d20"/>
    <circle cx="46" cy="56" r="1.7" fill="#424c00"/><circle cx="54" cy="56" r="1.7" fill="#424c00"/>
    <path d="M30 64 Q50 78 70 64" stroke="#424c00" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="21" cy="66" r="4.2" fill="#f6c9d1" opacity=".75"/><circle cx="79" cy="66" r="4.2" fill="#f6c9d1" opacity=".75"/></svg>`},
];
window.avatarSvg = id => (window.AVATARS.find(a => a.id === id) || window.AVATARS[0]).svg;
