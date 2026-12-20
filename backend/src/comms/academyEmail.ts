const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export function academyEmail(message: { subject: string; text: string }) {
  const title = message.subject.replace(/^\[?Golden Boots\]?\s*\|?\s*/i, '');
  const content = message.text
    .split(/\r?\n/)
    .map((line) => {
      const text = line.trim();
      if (!text) return '';
      if (/^https:\/\/[^\s]+$/i.test(text)) {
        const label = text.includes('docs.google.com/forms/')
          ? 'Complete assessment'
          : text.includes('tab=feedback')
            ? 'Share feedback'
            : 'Open session';
        return (
          '<p style="margin:24px 0"><a style="background:#ffcf4d;color:#113f35;font-weight:bold;display:inline-block;padding:14px 22px;border-radius:9px;text-decoration:none" href="' +
          escape(text) +
          '">' +
          label +
          ' &rarr;</a></p>'
        );
      }
      const field = /^([A-Za-z ]{2,28}): (.+)$/.exec(text);
      return field
        ? '<div style="padding:10px 0;border-bottom:1px solid #dfe9e4"><strong style="color:#326659">' +
            escape(field[1]!) +
            '</strong><br>' +
            escape(field[2]!) +
            '</div>'
        : '<p style="margin:16px 0">' + escape(text) + '</p>';
    })
    .join('');
  return {
    ...message,
    html:
      '<div style="background:#eff5f2;padding:20px 10px;font:16px/1.55 Arial,sans-serif;color:#173c33"><div style="max-width:570px;margin:auto;background:white;border-radius:16px;overflow:hidden"><div style="background:#103e34;padding:25px;color:#ffd458;font:bold 13px Arial;letter-spacing:2px">GOLDEN BOOTS ACADEMY<h1 style="letter-spacing:0;color:white;font: bold 23px/1.3 Arial;margin:12px 0 0">' +
      escape(title) +
      '</h1></div><div style="padding:8px 24px 20px;word-break:break-word">' +
      content +
      '</div><div style="padding:18px 24px;background:#e0eee8;color:#34594f;font-size:13px">Golden Boots Academy &nbsp; / &nbsp; School &amp; football</div></div></div>',
  };
}
