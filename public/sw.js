// Embedded notification assets work without a network request or Access session.
const notificationIcon = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAYAAABS3GwHAAAACXBIWXMAAAsTAAALEwEAmpwYAAAX90lEQVR4nO3d91dU1x4FcP+ClyiOAjJUBWEoiogIqCBNKQKKBbAgSlGxhNijMc/Yni2gptmIPRbslWg0wRh7NCZGY4rp9m4SU9xvnTuFaTCFaXfO94e9lktjlPGzL/eee0qTuMhyyPMSunXUl3FCukZoZ6yQLsp0YBmjkVhlwkfrJEZIGWLaa2cUopVpp56RQjqrJ4xlhJAo7YSWqtJJlRJ5QuoSKaRYM8HydAwu0o1suJAInQxDRJA8HTRSKE9gIcI1MlQj7duyFOhNu4Ah9WQwwvy1M0iVUJY2ygxUJUSZ1iz5GglWxi9PJzK/XHl8tTMAQerxUaa/kED1ePfTSFtV+qKtV10CVMmpi6c8/kL6aEbK0htt9MUjW0hrnWShCeEn/CGc4m/dSigAXfnpyp/PJX6hAHTbQ7c9wZzi99NfALrnp3v+PC7w6ykA4Sf8edzg92uVqV4Awk/487jCr1YAwk/487jDrygA4Sf8eVziVxWAXnLRSy4Zh/h93TPRhPATfhmn+PUUgKY30PSGXG7w+7r3Ui8A4Sf8uVzhVysA4Sf8udzhVxSA8BP+XC7xqwpAU5ppSrOMQ/xCAQg/4Zdxit/HTVkAWsxCi1l8+cPv45aBJoSf8Adxil9RAFrGSMsYB3CJX6cAtIaX1vAGcYRfowCEn/AHcYZfVQDCT/iDOMQvFIDwE/4gTvHXFYD27aF9e3z4w+/jlo4mhJ/wB3KKX28BaMc22rEtkBP8OgUg/IQ/kCP8GgUg/IQ/kDP8Pq6KAhB+wh/IIX5vVgDCT/gDOcWvKABtUU5blPfjEr+8ALQ/P+3P780nfm/XNO0C0OEUdDhFX27waxWA8BP+vlzhVysA4Sf8fbnDrygA4Sf8fbnELxSADqSjA+kCOMVfVwA6jZFOY/TiD7+8AISf8HvxiV+rAHQOL53Dm8MVfm/XVGUBCD/hz+EOv6IAhN8e+EP9ByKp61gMzZuNiePewowpK7Fg9kYsXVyNd5ftFrJwzibMe309pk9agbLixchJm4Lo9sO527rEx0r4VQXorJ4wlhFCorQTWqpKJ1VK5AmpS6QQOoFdiT+q3XAMGzQXFQu24vCB87h25Tc8ffwPnv0Bs3L/7h84f/ZbrKuqweTyt5GeVI5gvwGE39U0/EIBCL/lr/zs/zM0fzbWrDiIy5//hD+ePjcbu7G5deMxdmytxUujKhEZOpSu/K6G8WsWgK78jcLfIagAY0srsH1LLW7dfGx18A3l98f/oPbDzzF+9BK0C8in2x5X/fjrCkD4zcafnToFa1Yesjv6+nLn1lOsf68GmSnj6Z7fVasALVkBCL/J+NnV/pUJy3Hu9Dd2B25s/vz9OT6s+Qz5Oa9y+8DrrYVfUQB64DUWf4SsADOnVeH6t7ftDroxOXXiCvL7zuAev6oANNrTMP7wwCGY9eoa/HT9rt3xWjKH9p5GStwYLq/8LF4te6IJ4W8Y//BBc3Hly1/sjtVaefr4H6x+dy/aBeZzh1+3ADTOr8KfEDMGO7YctztQW+XnH+6iZOg8rvBrFoDwq/DPmLxKeNlkb5T2yNb3jyEiaBAX+OsKQPgF/N0iR6Jm3zm7I7R3rn97G/0ypzg9fnkBCL+Av2ToAtz45aHd8TnSs8HsGe8Jt0POil+jALzO7QkLGIyK+VttMl1BjDmw5xRC/Qc4JX5VAXjF37l9EQ7sOW13ZI6eSxeuo0tkkdPhFwrAK/7kbuPw1aWf7Y5LLPnlp/vITp3gVPi9WvZQFoAv/Gz+zo/fO9dLLVvkwb0/MST3v06DX1EAvvAXDpyLe7d/tzsmsebJo79RWjjPKfDXFYAT/MUF8/Ho/jOrI/n+2k0cPnAOa1YexOzX1qJ81BIUDZmHvN6vCqu6+mW+goK8WSgtnI/pE5ejcsEWbN10DBfPfy8AszfyZwby+5N/UV5WIXr88gJwgn/EsIV49OAvi2N4/PAvnPj4MpYs3IbC/Nno3G4YgtjJ62aewC7zy0VWz4mY+9+1wuzNB3f/tDv4Z3rCRs3GjlgkavwaBXBm/KOKF+PxQ8tdWdn7gs0bjmLEsAUIDxoCmW+uIgMahV/fGt6wgHyMKV2MA3tPCWVzqO8Ej/9BccEc0eJXFcCZ8Y8pqbDIbcWdm0+xZcMxYaljiH++Gnrr4ddewN4xZAhmz1iD767dtDv+Z4qwz3ZQ/xmixO/VogeaODP+cSOXNGrxOXte2Lf7FEYXLxamRLPbEyF2wK++e0OgTz+MKJyP0yev2r0Az/4Abt54hKj2Q0WHX1EA58Q/prTCbPxfX/4VM1+pQlTYMNU2Jo6CX3slV9GQOcLDs71LUHvsElp7ZIoKv1eLFK0COAn+kUWLTL7tYUsGjx2+iOKC/8n38VHAd2T8ymWMAZ59MLp4od1Xqr08ukJU+DUL4ERDnaY88LIHy41rjyAjeYIGerHgV1/JFeqfi6WLt9ntYfnLiz/A1z1DNPjrCuBEL7mMHedn/x0bp4+PLtPYsU2s+NWTGDsSHx+5aJcSDOw3XTT4PYUCOAn+gtxZwqt6Q/9AD+89Q9Xy/YiPGqWzXaEz4Feu5GI/nj7pXTyw8cKetyqrRYNfVQCx42f7a9670/A/NCuHcMWPGqV3r05nwq++kKVbVCmOH7tkswKc/OSyaPALBXD2N7ysGGyj2a4dR9S7Ua2z4leu5PKXZmPRvI3CFAZrF+C3Xx6IBr/+AogIP9ucqr6hzru3nuLtyp3o0qGkwV2anR2/+kquvJzp+OWne1YtwJ2bT0SDX7cAIsHPfu3Nih3C0KW+eesL5mxC53ZFBrco5wm/cjFLp7AC1B793GoFuHf7d9Hg92yRrFYAkeCPixqFD2su6Hzw31z5Da9OXoUOsgKj9ufnEb8y/l69sfKt3VYpwJmTV0WDv64AIsH/0sgl+PXnB6oPm93776r+BMMGzkVYwCCjD6ewNP5g337IjMlEcUYqRmamIi8xHZ1kfSyGv2NgJvrHpaAkLQHDeiQiLaon2nplNXrrkkkvLbX49OuqFftEg19eABHgLxgwC6dOyOe9/PHkX+HHbI/OmPBik09msST+gp7pOLwwBk/3twcOhyoSAnwQguc1wbj2XjjeGBGP2NBsk/FHy3rhjZJoXFsVhOf7fID93sA+Fi8hT7Z549CsUAxMSGjU1iX9MicLD66WKkBun6miwa8qgCPhZz9O6VYuvNFdOOd9HK25gNoPL2H5W3uEmZ0x4SVmH0tkKfxx4X1QWxkDHAmTRws/PggGPpDJUxOEP/cFY2lZN4S16W0Qf6hfNpaNisGfu1oD+32B/br4sddTESmw1wMfzZMhWpZm9tYlXSKH44sL1xuN/+K570SFXygAL2dyWQp/r9gs3N0ZYTR+eQKBQ21xrSoMiRG96sWfEJ6Ba6tlCvgN4Zeq8GMPSyvc3uCNnhEpZm9dEuLfHx8cONuoBTL5faeJCr+eAhD+hq/8vevwH9bGH9wgfnkCcG+bDNmxaTr4s2NTcW9rgBp84/EL2e2OOxs8he8E5m5d0tojE8sqtplVgIVzN4gOv1YBCH9D+IN8++PEsuhG4Rdy0B+3twShe3iGxpX/9ua2jcKP3W5CaucFCJAbs3XJ5PJleGjC2un3Vu6Hr3u66PB7SlQFIPyGHniLMtItgh8H2wi5siIEMp/eQq6uDLYIfux2BXa5YkhSt0ZvXZISX4bPzn3bIHz2snHCuCWivPIz/J6SJFYAwm/MUGdtZbSR+AMN4seB1kKWlcUID7zm4XfXix+7WuLYnACL7Nvj1ypDmON//sw1nZddbLgzXJYvavzyAtADr0H87f374q9D7erHX2M6fhzww997W+PvPX51+Pep4/c0Cz92tcBf1S0h886w6L49ndoVoFdKOdKTxsHPo5foRnv04VcVgEZ7Gn7DO7RnWh18C+EXon7ltxB+7GSRID++m1Ps2+NlRfxCAQi/4ekN0walWBi/r1Xxs0zKiSL8LRrGr1UAGuevb27PohEJJuL3txH+lnrxY2dzzBvSga78LRrGr1YAwt/QxLYFJYnG4z9oIfzqIz0m4scOF8wdHEG3PS0axi+VF4DwG5rVOSUvRQ1/kMPjZ3k5O4ru+SUN468rAOfTGwxNac5PTLMCfi8L4m+ugR87miEnJo4eeCUN45cXgPAbnM8f6pcjTGgzDb+f3fA/29IcbaVsJIdGezwbwC+VJKIJXfmNW8xyoiJSC3+AYfz7LYFffaTHMH5sb4baOT6EX2IYv1YB6LanoZVck3MTrYTfw6L4sb0pyjM70Ti/xDB+tQIQfkPLGMP9++DxLpkD428q5OGG5pB5p9FLLolh/IoCEH5j1/C+Oy7WRPzeNsWP7S9iWXEI4ZcYh1+nALyP9hhaw9tZloWnO9uq4dc3tcG4VVym4Vcf5qwf/9NNLujQpgf30xs8jcSvUQDCb9wC9sWlXa2A363R+FnmDwkj/BLj8asKQPiN370hxK83flgX5HD4r7/rigBpGtcT2zxNxC8UgPCbvnXJ4KQUPN9vLH6pBfE304v/+bYXMDg+lvBLTMMvbZ7ACkD3/Obs27NxcieLruIyC381ywtYMzaQ8EtMx19vAeiB1/C+PWGts/D1ykAL4m9hFv4rS9wR5KW89aHbHqkJ+PUWgPAbv2NbUoc0PKz2a/QSRnPxP9nQFIntEgi/xPQrv94CEH7T9+pk2xX+u9fbhvhfEPJ8239Q2rMz4ZeYj1+jAGLC3zGkEK+N34zqtZdx+shDHD94G7s3fo3XJ1ejZ9wEm29U+1ZZlEVWcRmLH9X/wZLhyhdedNsjNRO/qgBiwp/afRLOf/QUV8+i3mxefRHZKdNstktzgDQLR+cGWwC/i1H4j7zmAz93Lfg01AlT8QsFEBN+lj2brjWIX5krZ57jzflH0TFkmE22KA/2ycTZikCzlzAai//ColaQCQ+9hF/aiCu/gQI4Jv6+6TONwq+eT2ruICf1NZvszx8RkIFvVrS2Gv7v32mJCP8Uwi8x/55fPR7Nu+srgGPiZ/N6Fs08YHIBWL46/RzTXtoo3ApZ+3CK2JBU/LrG2zz82+vHf2O1BLGyZIfG7+eejnYBuegaUYRuHUsQHpiHNh4ZDotfTwEcFz/LlqrPzSqAMisqjyO0TZ7VT2ZJj0zB/U1SM/G/qIP/3loXpHTo7lD4fdx6IrnLWEwduwarKo/j43038OXJv7Fl9QVML1+PAb1eQ5eIIgR4ZTksfq0CODZ+NqNz14arjSoAy+6NVxEZUmj1Y4nSo5Jxf1Mrkxay6MP/aH0z9OoU5zD4U+PLsfj1/Tj5wT3Vs9bmVRdQOGC+cGqNvef2mIJfrQCOj59l/bvnGl0AlmN7byA+arTVz+TKiErEg03ujcKfFWV//G29e2Nc8Tuo2f6DxiDDmrdOIil2tMNMbDMVv6IA4sDP5vHPmrrdIgVgOXv0EbJ7TLP6gXSZnRPwYKObyfgfr38R2Z272RV/aJv+ePXljTh77JHGZ7dxxTk1+OLFLxRALPhZMpNfsVgBWL749C8UDaywGn7lFuU5sd3x6H1X46/865qiT3RXu+EP8MzCxFGr8dnHmu9bzn/0BCMLKuHt2tMp8OspgOPiFw6p8OmPT2vk956WCvtWPnXseqvhV25RntEpAffXu+qdzqyO/+G6pna78vu6paFkUAVOHLqj8zmx253woHyHm8/fGPxaBXBs/MppDfOm77JoAZSpnFODAO++VsGvTHpkd9xd26Je/A/WNUWmne75c1Kn41D1dZ3P5fKpf1BeutwhF7M0Fr9H83hlAcSBnyUusgyXT/9rlRJUr/kSkaHDrIJfmaT2ibhR1UIH/50qF/ToEG9z/DHhRdi4XP/gwqnD95GRONFp8Xu4CAUQD37l3J5175y1SgFY2PBeVvIrVsGv3J8/oV0CflstUeG/tdoFyeG2HecP8MrGzEmbhbF7fZ/Dnk1fIyJooFPj1yiAWPCz5KTOsFoBlN/2J5W9J3wnsDR+ZboEJ+HH5S3w6woJ4kMTbYp/UJ85OH7odr1f/9q3TwkvsJwdv6oAYsKvnNhWtfRTq5aAZfOqi8ItkaXxK9M1OEmIrfB37ViC91d+1uDXvPh1duJjGhf4hQKIET9Ll4iR+PzEM6uX4MyHDzG4zzyL47fl7g0yv76Y9+pO4TtbQ1/r1HFrHXb3BmvglxdAhPiVszpnTNhs9QIos6ryE0TICkSF388tHaMKl+HM0YcGJwuWFS7jDr9aAcSHn4UdXs3m9tiqBOeOPcaIgqVoI81yePyZSZNxcOt3Br+myyf/xtD+/+MSv6IA4sSvnNEZG14iTGuwVQlY9m3+BlnJUx0Sf1ynkVhZUWv0m/C87Jnc4tcogBjxK6c0D+ozT3ija8sSsLAH8cSYsQ6BPzl2HKqWnjD6c2DTGtITxnON38MlTl4AMeNXTmm25fOAeoRZkW+eRGrceJvjZ6M1/dJnYMvqiyb9ndkLrsToMu7xCwVwBvzK2ZxvvG7eijGL3Rq9fw2lg5cg0KevVfFHtx+GGeM34vjBWyb/HWsP3ERM+HDC7xKHVqoCOAF+lrbeOcJojT1LwHLxkz+xeskJFA5YiLCA/Ebjb+uVjayUKZg1ZRsObdedr2Ns2O+NkA0i/C5y/PICOAl+5ZTmIB82VeKM3UugfotUs/1HvDHrAMYOfwd9ek5DdPsiBPn208Ev8+uH2A4lyEqZijHD38aimfuwZ9NVg+P3xqR6zReQ+eUQfpc6/IoCOA9+5ZRmNqvz7YVH7Y7fmCFINrTKRmOs+eesXvIJ/KW9CL+LJn6dAjgDfmXYz895Zafdkdv7u8/MyVuEBey8j/Z46MGvUQBnwq8+n3/iqCqrTZ925LDVXGxnBkc+nEJqZ/yqAjgrfuWU5uwe03HyyH27o7TlizqdkR7CD90CdEMTZ8ev2rUtuECY3WlvnNYMm9PDJr219sgg/C6G8bdqpiyAk+NXzudnv5ftKl3fIhAx5+ieX5HW/WWHP5NL6kD45QXgBL/6fP7uncdg14YrdkdrqZEk9qDbxkNrlIfwwxB+vQVwdvzK+fz+0myUl67Ehdrf7Y7Y3Kx757TwVlgMpzFKHezKr7cAvOBXT1jAQMyaUm2TxTWWyo51l5GZPFk0R5FKHRS/RgF4xK8+n79TaKGwNcpXFnjraq1srbqI3j2miuocXqkD41cVgHf86ukYXIDp5ZuEpZD2Bs/C3hK/Of8I4juPEt0h1FIHxy8UgPDrX8zS1quPMLNz63uXhOFFW6Jnfx6b4jxiSCWC/fqJ8gR2qQjwt2rWVVEAuvI3uJilg2wwxhS9I2wDzmZ6WgM924B2ZeVxjBy6FO0D800+nILwx5mMX14Awm/SSq7W0iykxY8XplgsX/wx9m351uRSsNVYO9Z9hcWz9qOs8E0kxY4VFrCbezIL4Y8zC7+eAvB3z2+JZYzs5yJkg5EYPUaYyjyw92wUDliAQTlzFZmDXomT0CWiWNhr35LHEhH+OLPxaxWA8Ntr3x7C391m9/z1FIDwE/4kp3/gracAhJ/wJ3GJ350VgO756bbHk1P8mgWgB16655fwhd+9WRdFAQg/4Zfwh19eAMJP+CV84ndvqioAjfPTUGcSd/gVBSD8hD+JS/yqAtAbXnrJJeUQv1AAwk/4pZzi1ywAze2h6Q0SvvDXFYDwE34Jf/jlBSD8hF/CJ373prGaBeB5SjPN6kzkDr9GAQg/TWmWcoZfVQDCT/ilHOIXCkD4Cb+UU/xqBaB7flrJlcAdfkUBCD/hT+ASv7wANNpDa3ib84lfowA01EkL2KWc4XdrGiMvAOEn/FIO8QsFIPyEX8opfrUC0Bte2renO3f43V4UCkD4CX93LvFrFoDm9tCObc35wl9XAMJP+Jvzh19eAMJP+JvziV9VAJrSTBvVenCI3+3FaDQh/ITfg1P8igLQYhbaorw7l/h1C0AruehwChd+8GsWgPATfhe+8NcVgPATfhf+8MsLQPgJvwuf+BUFoN0b6EC6eC7xCwWgrUvoNEYPTvG7vdhZTwFo3x46itSFD/y6BSD8hN+FH/yaBSD8hN+FL/yuqgIQfsLvwh9+1xdYAQg/4XfhE7+qALRRrVoJWiiTooqn3iTXH0myzuHTvJ7D6+7A+IUCEH7C34pT/HoKQFuU05U/jhv8WgUg/IQ/jiv8ri9EKQtA+Al/HHf4FQUg/IQ/jkv8rAD/B6mge6stqN8nAAAAAElFTkSuQmCC";
const notificationBadge = "data:image/png;base64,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";
/* Nuzzle receives visible notifications only. No request interception or cache. */
// Bounded, content-free device events. Diagnostics never block notification display.
function logPush(event, outcome, kind, details = {}) {
  return new Promise((resolve) => {
    let finished = false; const done = () => { if (!finished) { finished = true; resolve(); } };
    const timer = setTimeout(done, 2000);
    try {
      const open = indexedDB.open("nest-push-diagnostics-v1", 1);
      open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains("events")) open.result.createObjectStore("events", { autoIncrement: true }); };
      open.onerror = open.onblocked = () => { clearTimeout(timer); done(); };
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction("events", "readwrite"), store = tx.objectStore("events");
          store.add({ time: new Date().toISOString(), event, outcome, kind, ...details });
          const count = store.count(); count.onsuccess = () => { let n = Math.max(0, count.result - 150); if (!n) return; const cursor = store.openCursor(); cursor.onsuccess = () => { if (cursor.result && n > 0) { cursor.result.delete(); n--; cursor.result.continue(); } }; };
          tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); clearTimeout(timer); done(); };
        } catch { db.close(); clearTimeout(timer); done(); }
      };
    } catch { clearTimeout(timer); done(); }
  });
}
function pushKind(tag) {
  if (tag === "nest-test") return "test";
  if (tag.startsWith("task-comment:")) return "task_comment";
  if (tag.startsWith("task-created:")) return "task_created";
  if (tag.startsWith("task-snooze:")) return "task_reminder";
  if (tag.startsWith("nest-task-")) return "task_reminder";
  if (tag.startsWith("shopping-add:")) return "shopping_added";
  if (tag.startsWith("shopping-bought:")) return "shopping_bought";
  return "other";
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
const taskActions = [{ action: "complete", title: "Erledigt" }, { action: "snooze", title: "Schlummern" }];
function diaryPath(path) {
  if (path === "/?view=diary") return path;
  const prefix = "/?view=diary&symptom=";
  if (typeof path !== "string" || !path.startsWith(prefix)) return null;
  try {
    const id = decodeURIComponent(path.slice(prefix.length));
    if (/^[a-zA-Z0-9._:-]{1,160}$/.test(id)) return prefix + encodeURIComponent(id);
  } catch { /* Ignore malformed links from old notifications. */ }
  return null;
}

self.addEventListener("push", (event) => {
  let message = { title: "Nuzzle", body: "Eine Aufgabe wartet auf dich.", tag: "nest-task", url: "/?view=tasks" };
  try { if (event.data) message = { ...message, ...event.data.json() }; } catch { /* Display a useful generic notification. */ }
  const kind = pushKind(String(message.tag));
  const details = { workerVersion: "notification-actions-v4", ...(typeof message.attemptId === "string" && /^[a-f0-9]{64}$/.test(message.attemptId) ? { attemptId: message.attemptId } : {}) };
  const receipt = logPush("push_received", "received", kind, details);
  const display = Promise.resolve().then(() => self.registration.showNotification(String(message.title).slice(0, 100), {
    body: String(message.body).slice(0, message.medication === true && message.url === "/?view=diary" ? 3200 : 240),
    icon: notificationIcon, badge: notificationBadge, tag: String(message.tag).slice(0, 100),
    ...(message.actions === true && Number.isSafeInteger(message.taskId) && typeof message.occurrence === "string" ? { actions: taskActions } : {}),
    data: { url: message.url === "/?view=shopping" ? message.url : diaryPath(message.url) ??
        (Number.isSafeInteger(message.taskId) ? `/?view=tasks&task=${message.taskId}` : "/?view=tasks"),
      taskId: message.taskId, occurrence: message.occurrence },
  })).then(() => logPush("notification_shown", "success", kind, details), (error) => {
    const allowed = ["AbortError", "InvalidStateError", "NotAllowedError", "NotSupportedError", "SecurityError", "TypeError"];
    const errorName = allowed.includes(error?.name) ? error.name : "UnknownError";
    const permission = typeof Notification !== "undefined" && ["granted", "denied", "default"].includes(Notification.permission) ? Notification.permission : "unavailable";
    const errorCategory = permission === "denied" || errorName === "NotAllowedError" || errorName === "SecurityError" ? "permission" : errorName === "NotSupportedError" ? "unsupported" : errorName === "TypeError" ? "invalid_options" : "other";
    return logPush("notification_failed", "error", kind, { ...details, errorName, errorCategory, permission });
  });
  event.waitUntil(Promise.all([receipt, display]));
});
self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  event.waitUntil((async () => {
    if (event.action) {
      // Older snooze buttons also schedule the next day.
      const action = event.action === "complete" ? "task-complete" :
        ["snooze", "snooze-more", "snooze-15", "snooze-60", "snooze-1440"].includes(event.action) ? "task-snooze" : null;
      if (!action || !Number.isSafeInteger(data.taskId) || typeof data.occurrence !== "string") return;

      const tag = notification.tag || `nest-task-${data.taskId}`;
      const taskBody = data.taskBody ?? (data.actionFailed ? "" : notification.body);
      let succeeded = false;
      try {
        const subscription = await self.registration.pushManager.getSubscription();
        if (subscription) {
          const response = await fetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, endpoint: subscription.endpoint, taskId: data.taskId, occurrence: data.occurrence }) });
          succeeded = response.ok && !response.redirected && response.headers.get("content-type")?.includes("application/json");
        }
      } catch { /* The notification below allows a retry. */ }

      try {
        const title = succeeded ? (action === "task-complete" ? "Aufgabe erledigt" : "Erinnerung verschoben") : notification.title;
        await self.registration.showNotification(title, {
          body: succeeded ? taskBody : "Aktion fehlgeschlagen. Erneut versuchen oder Aufgabe öffnen.",
          tag, icon: notificationIcon, badge: notificationBadge, silent: true,
          ...(succeeded ? { data: { taskId: data.taskId } } : { actions: taskActions, data: { ...data, taskBody, actionFailed: true } }),
        });
      } catch { /* Leave the original notification available if replacement fails. */ }
      return;
    }

    notification.close();
    const path = data.url === "/?view=shopping" ? data.url : diaryPath(data.url) ??
      (Number.isSafeInteger(data.taskId) ? `/?view=tasks&task=${data.taskId}` : "/?view=tasks");
    const url = new URL(path, self.location.origin);
    if (data.actionFailed) url.searchParams.set("notification_error", "1");
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) { existing.postMessage({ type: "nuzzle-notification-open", url: url.pathname + url.search }); await existing.focus(); }
    else await self.clients.openWindow(url.href);
  })());
});
