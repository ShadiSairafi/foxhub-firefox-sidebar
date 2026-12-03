/**
 * FoxHub — 100% Local Multi-Account Gmail Engine
 * Supports:
 * 1. Multi-Session Auto-Discovery (u/0 .. u/5) via Gmail Atom Feed + Local Session Tokens
 * 2. Interactive Google Account Sign-In ("Add Account" popup flow via accounts.google.com/AddSession)
 * 3. Optional Local OAuth 2.0 Flow (browser.identity.launchWebAuthFlow with user's Client ID)
 * 4. Instant Actions: Mark Read/Unread, Trash/Delete, Archive, Star, Spam, Full Thread Reader, Quick Reply
 * 5. Pure-DOM-tree sanitizer & renderer (100% AMO compliant)
 */

(function (global) {
  const ACCOUNT_COLORS = [
    '#D95032', // Terracotta
    '#2E6F53', // Botanical Sage
    '#2B6CB0', // Aegean Blue
    '#C8526C', // Rosewood Blossom
    '#C86D22', // Tuscan Ochre
    '#6B4E9B'  // Wisteria Plum
  ];

  const LABEL_FEEDS = {
    'inbox': '',
    'primary': '^smartlabel_personal',
    'important': 'important',
    'starred': 'starred',
    'social': '^smartlabel_social',
    'promotions': '^smartlabel_promo',
    'updates': '^smartlabel_notification'
  };

  const UNSAFE_EMAIL_TAGS = new Set([
    'script',
    'meta',
    'iframe',
    'object',
    'embed',
    'link',
    'base',
    'applet',
    'frame',
    'frameset',
    'foreignobject',
    'noscript',
    'animate',
    'animatecolor',
    'animatemotion',
    'animatetransform',
    'set',
    'discard'
  ]);

  const URL_ATTRS = new Set([
    'href',
    'src',
    'action',
    'formaction',
    'xlink:href',
    'poster',
    'background'
  ]);

  const HTML5_VOID_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);

  const KNOWN_NON_OTP_TOKENS = new Set([
    'UTF8', 'UTF16', 'UTF32', 'SHA1', 'SHA256', 'SHA384', 'SHA512', 'MD5',
    'TLS10', 'TLS11', 'TLS12', 'TLS13', 'SSL2', 'SSL3', 'HTTP2', 'HTTP3',
    'HTML4', 'HTML5', 'CSS3', 'WIN32', 'WIN64', 'X86', 'ARM64', 'AMD64',
    'H264', 'H265', 'HEVC1', 'MP3', 'MP4', 'AV1', 'VP9', 'IPV4', 'IPV6',
    'OAUTH2', 'BASE64', 'ISO8601', 'B2B', 'B2C', '2FA', 'MFA', 'OTP', 'SMS',
    'COVID19', 'GPT4', 'GPT4O', 'GPT5', 'ES2023', 'ES2024', 'ES2025', 'ES2026',
    'EC2', 'S3', 'V2', 'V3', 'WEB3', 'PCIE4', 'PCIE5', 'DDR4', 'DDR5', 'USB4'
  ]);

  const NON_KEY_HYPHEN_PREFIX =
    /^(?:INV|ORD|ORDER|REF|REQ|TXN|ERR|UTF|ISO|AWS|GCP|GPT|HTTP|TLS|SSL|SHA|USD|EUR|GBP|US|EU|AP|CA|UK|SKU|ID|PO|SO|PR|MR|CR)-/;

  const BLOCK_EMAIL_TAGS = new Set([
    'P', 'DIV', 'TR', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'BR', 'HR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'BLOCKQUOTE', 'TABLE', 'UL', 'OL'
  ]);

  /**
   * Extract readable text from a sanitized/parsed email DOM node while preserving
   * block & table-cell boundaries (crucial in detached DOMParser documents where
   * textContent otherwise concatenates adjacent <td>/<div> cells with zero spaces).
   */
  function extractReadableEmailText(rootEl) {
    if (!rootEl) return '';
    const chunks = [];
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const txt = node.nodeValue || '';
        if (txt) chunks.push(txt);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = (node.tagName || '').toUpperCase();
      if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'NOSCRIPT' || tag === 'HEAD') return;
      if (tag === 'BR' || tag === 'HR') {
        chunks.push('\n');
        return;
      }
      const isBlock = BLOCK_EMAIL_TAGS.has(tag);
      const isCell = tag === 'TD' || tag === 'TH';
      if (isBlock) chunks.push('\n');
      else if (isCell) chunks.push(' ');
      const children = node.childNodes;
      for (let i = 0; i < children.length; i++) {
        walk(children[i]);
      }
      if (isBlock) chunks.push('\n');
      else if (isCell) chunks.push(' ');
    };
    walk(rootEl);
    return chunks
      .join('')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t\u00A0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Smart Context-Scored 1-Click OTP / 2FA & Activation Key Extractor
   * Evaluates all candidates with context weighting instead of returning the first
   * semi-code-looking number or token in an email.
   */
  function extractVerificationCode(subject = '', snippet = '') {
    const subjStr = String(subject || '').replace(/\r\n?/g, '\n').trim();
    const bodyStr = String(snippet || '').replace(/\r\n?/g, '\n').trim();
    if (!subjStr && !bodyStr) return null;

    const rawCombined = subjStr ? `${subjStr}\n${bodyStr}` : bodyStr;
    const subjBoundary = subjStr.length;

    const maskSpace = (m) => (m.includes('\n') ? '\n' : ' ');

    // Strip common false-positive patterns while keeping line structure intact
    const cleaned = rawCombined
      .replace(/[A-Za-z0-9-]+(?:\.{2,}|…)\s*$/g, ' ')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\bwww\.[^\s]+/gi, ' ')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, ' ')
      .replace(/(?<![A-Za-z0-9])#[0-9a-fA-F]{3,8}\b/g, ' ')
      .replace(/[A-Za-z0-9_.-]*#\d{2,10}\b/g, ' ')
      .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
      .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm|utc|gmt|est|edt|pst|pdt|cet|cest|ist)?\b/gi, ' ')
      .replace(/\b(?:\d{1,3}\.){2,3}\d{1,3}\b/g, ' ')
      .replace(/\bv?\d+\.\d+(?:\.\d+)*\b/gi, ' ')
      .replace(/(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, ' ')
      .replace(/\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g, ' ')
      .replace(/[$€£¥₹]\s*\d[\d,.]*/g, ' ')
      .replace(/\b\d[\d,.]*\s*(?:usd|eur|gbp|cad|aud|jpy|sar|aed|egp|inr|%)\b/gi, ' ')
      .replace(/\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g, ' ')
      .replace(/\b(?:zip|postal(?:\s+code)?|p\.?\s*o\.?\s*box)\s*(?:#|:|-)?\s*\d{4,6}\b/gi, ' ')
      .replace(
        /\b(?:order|invoice|receipt|ticket|case|ref|reference|tracking|shipment|parcel|account|customer|member|user|client|transaction|payment|booking|reservation|confirmation\s+(?:no\.?|number|#)|error\s+code|status\s+code|exit\s+code|zip\s+code|postal\s+code|area\s+code|promo\s+code|coupon\s+code|discount\s+code|referral\s+code|source\s+code|dress\s+code|color\s+code|bar\s*code|qr\s+code)\s*(?:is|[:=#-])?\s*(?:no\.?\s*)?(?:[A-Za-z0-9-]{3,20})?\b/gi,
        maskSpace
      )
      .replace(
        /\b\d+(?:\.\d+)?\s*(?:px|em|rem|pt|vh|vw|ms|sec|secs|seconds?|min|mins|minutes?|hr|hrs|hours?|days?|weeks?|months?|years?|kb|mb|gb|tb|hz|khz|mhz|ghz)\b/gi,
        ' '
      );

    // Require genuine 2FA / OTP / verification / activation intent (after stripping promo/zip/error/order false positives)
    const hasOtpIntent =
      /\b(?:G-\d{5,8}|verification\s+code|security\s+code|login\s+code|sign-?in\s+code|one-?time\s+(?:code|passcode|password|pin)|otp|2fa|two-?factor|passcode|steam\s+guard|confirmation\s+code|auth(?:entication)?\s+code|access\s+code|verify\s+(?:your|this|the)\s+(?:email|account|identity|login|sign-?in|device)|confirm\s+(?:your|this|the)\s+(?:email|account|identity|login|sign-?in)|(?:your|the|following|this|enter|use)\s+(?:[a-z0-9-]+\s+){0,2}(?:code|pin|passcode)|code\s*(?:is|[:=-])|is\s+(?:your|the)\s+(?:[a-z0-9-]+\s+){0,2}(?:code|pin|otp|passcode)|activation\s+(?:key|code)|product\s+key|redeem\s+(?:your\s+)?(?:code|key)|license\s+key|game\s+key|launch\s+code|shareable\s+code)\b/i.test(
        cleaned
      );
    if (!hasOtpIntent) return null;

    const candidates = [];

    const normalizeCode = (raw) => {
      const trimmed = String(raw || '').trim();
      if (/^\d{3}[\s-]\d{3}$/.test(trimmed)) {
        return trimmed.replace(/[\s-]/g, '');
      }
      return trimmed;
    };

    const isValidCandidate = (rawCode, opts = {}) => {
      const code = normalizeCode(rawCode);
      if (!code || code.length < 4) return false;
      if (KNOWN_NON_OTP_TOKENS.has(code.toUpperCase())) return false;
      if (opts.isGoogleG) return /^G-\d{5,8}$/i.test(code);
      if (opts.isHyphenKey) {
        if (NON_KEY_HYPHEN_PREFIX.test(code)) return false;
        return /^(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])(?:[A-Z0-9]{3,6}-){2,5}[A-Z0-9]{3,6}$/.test(code);
      }
      if (/^\d{4,8}$/.test(code)) {
        if (code.length === 4 && !opts.allow4Digit) return false;
        if (code.length === 4 && !opts.strictLabel && /^(?:19|20)\d{2}$/.test(code)) return false;
        return true;
      }
      if (opts.allowSteamAlpha && /^[A-Z0-9]{5}$/.test(code)) {
        return true;
      }
      return /^(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,8}$/.test(code);
    };

    const computeContextAdjustment = (startIdx, endIdx, normalizedCode) => {
      let adj = 0;
      if (subjBoundary > 0 && startIdx < subjBoundary) adj += 18;
      if (/^\d{6}$/.test(normalizedCode)) adj += 12;

      const beforeChar = startIdx > 0 ? cleaned[startIdx - 1] : '\n';
      const afterChar = endIdx < cleaned.length ? cleaned[endIdx] : '\n';
      if ((beforeChar === '\n' || startIdx === 0) && (afterChar === '\n' || endIdx === cleaned.length)) {
        adj += 16;
      }

      const nearBefore = cleaned.slice(Math.max(0, startIdx - 110), startIdx);
      const immBefore = cleaned.slice(Math.max(0, startIdx - 28), startIdx);
      const nearAfter = cleaned.slice(endIdx, Math.min(cleaned.length, endIdx + 90));

      if (
        /(?:unsubscribe|all\s+rights\s+reserved|copyright|©|\binc\.|\bllc\b|\bltd\.|\bstreet\b|\bavenue\b|\bboulevard\b|\bpkwy\b|\bparkway\b|san\s+francisco|mountain\s+view|menlo\s+park|seattle|california|new\s+york)/i.test(
          nearBefore
        )
      ) {
        adj -= 75;
      }
      if (
        /(?:order|invoice|receipt|ticket|case|ref|reference|tracking|account|customer|member|zip|postal|phone|tel|fax|ext|port|error|status|exit|build|commit|version|step|item|qty|total|usd|eur)\s*[:#-]?\s*$/i.test(
          immBefore
        )
      ) {
        adj -= 95;
      }
      if (
        /\b(?:verification|verify|security\s+code|login\s+code|sign-?in\s+code|one-?time|otp|2fa|two-?factor|passcode|steam\s+guard|confirmation\s+code|auth(?:entication)?\s+code|expires?\s+in|valid\s+for|do\s+not\s+share)\b/i.test(
          `${nearBefore} ${nearAfter}`
        )
      ) {
        adj += 16;
      }
      return adj;
    };

    const addCandidate = (rawCode, baseScore, startIdx, endIdx, opts = {}) => {
      if (!isValidCandidate(rawCode, opts)) return;
      const code = normalizeCode(rawCode);
      const score = baseScore + computeContextAdjustment(startIdx, endIdx, code);
      candidates.push({ code, score, index: startIdx });
    };

    // 1. Explicit Google G-XXXXXX codes
    const gRegex = /\b(G-\d{5,8})\b/gi;
    let m;
    while ((m = gRegex.exec(cleaned)) !== null) {
      addCandidate(m[1].toUpperCase(), 130, m.index, m.index + m[0].length, { isGoogleG: true });
    }

    // 2. Strongly labeled BEFORE-code ("Your verification code is: 849201", "Discord verification code\n839201")
    const labeledBeforeRegex =
      /\b((?:security|verification|verify|login|sign-?in|access|confirmation|auth(?:entication)?|one-?time|2fa|two-?factor|steam\s+guard|launch|shareable)\s+(?:code|passcode|pin|password)|otp(?:\s+code)?|passcode|(?:your|the|following|this)\s+(?:[a-z0-9-]+\s+){0,2}(?:code|pin|passcode)|code)(?:\s+(?:is|below|on\s+(?:the\s+|this\s+)?page|to\s+(?:sign\s+in|log\s+in|verify|confirm|continue|complete)[^:\n]{0,24})\s*[:=\-–—]?\s*|\s*[:=\-–—]\s*|\s*\n+\s*|\s+)(?:is\s*[:=-]?\s*)?(\d{3}[\s-]\d{3}|\d{4,8}|[A-Z0-9]{5,8})(?![A-Za-z0-9-])/gi;
    while ((m = labeledBeforeRegex.exec(cleaned)) !== null) {
      const labelTxt = m[1] || '';
      const rawTok = m[2] || '';
      const tokStart = m.index + m[0].lastIndexOf(rawTok);
      const isSteam = /steam\s+guard/i.test(labelTxt);
      const hasStrongSep = /[:=\-–—\n]|\bis\b/i.test(m[0].slice(labelTxt.length, m[0].length - rawTok.length));
      addCandidate(rawTok, hasStrongSep ? 112 : 102, tokStart, tokStart + rawTok.length, {
        allow4Digit: true,
        strictLabel: true,
        allowSteamAlpha: isSteam
      });
    }

    // 3. Strongly labeled AFTER-code ("482910 is your Instagram code", "Use 918273 to verify your account")
    const labeledAfterRegex =
      /(?<![A-Za-z0-9-])(\d{3}[\s-]\d{3}|\d{4,8}|[A-Z0-9]{5,8})\s+(?:is\s+(?:your|the)\s+(?:[a-z0-9-]+\s+){0,3}(?:code|pin|otp|passcode|verification|confirmation)|to\s+(?:verify|confirm|sign\s+in|log\s+in|complete\s+(?:your\s+)?(?:sign-?in|login|verification)))/gi;
    while ((m = labeledAfterRegex.exec(cleaned)) !== null) {
      const rawTok = m[1] || '';
      addCandidate(rawTok, 114, m.index, m.index + rawTok.length, {
        allow4Digit: true,
        strictLabel: true
      });
    }

    const actionVerbRegex =
      /\b(?:use|enter|type|input)\s+(?:the\s+(?:code\s+)?)?(\d{3}[\s-]\d{3}|\d{4,8}|[A-Z0-9]{5,8})\s+(?:to\s+(?:verify|confirm|sign\s+in|log\s+in|activate|continue)|on\s+the\s+|as\s+your\s+(?:code|otp|pin|passcode))/gi;
    while ((m = actionVerbRegex.exec(cleaned)) !== null) {
      const rawTok = m[1] || '';
      const tokStart = m.index + m[0].indexOf(rawTok);
      addCandidate(rawTok, 110, tokStart, tokStart + rawTok.length, {
        allow4Digit: true,
        strictLabel: true
      });
    }

    // 4. Multi-segment activation / Steam / product keys (only in activation/redeem/key emails)
    const hasActivationKeyIntent =
      /\b(?:activation|product\s+key|redeem|steam|license\s+key|game\s+key|voucher|cd\s+key|serial\s+(?:key|number)|gift\s+(?:code|key))\b/i.test(
        cleaned
      );
    if (hasActivationKeyIntent) {
      const hyphenKeyRegex =
        /(?<![A-Za-z0-9-])(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])(?:[A-Z0-9]{3,6}-){2,5}[A-Z0-9]{3,6}(?![A-Za-z0-9-])/g;
      while ((m = hyphenKeyRegex.exec(cleaned)) !== null) {
        addCandidate(m[0], 104, m.index, m.index + m[0].length, { isHyphenKey: true });
      }
    }

    // 5. Proximity-anchored fallback (NEVER grabs random unanchored numbers/strings far from OTP wording)
    const anchorPositions = [];
    const anchorRegex =
      /\b(?:verification|verify|security\s+code|login\s+code|sign-?in\s+code|one-?time|otp|2fa|two-?factor|passcode|steam\s+guard|confirmation\s+code|auth(?:entication)?\s+code|access\s+code|your\s+code|enter\s+(?:the\s+|this\s+)?code|code\b|pin\b)\b/gi;
    while ((m = anchorRegex.exec(cleaned)) !== null) {
      anchorPositions.push(m.index + Math.floor(m[0].length / 2));
    }
    const minAnchorDist = (pos) => {
      let best = Infinity;
      for (let i = 0; i < anchorPositions.length; i++) {
        const d = Math.abs(pos - anchorPositions[i]);
        if (d < best) best = d;
      }
      return best;
    };

    const numFallbackRegex = /(?<![A-Za-z0-9-])(\d{3}\s\d{3}|\d{5,8})(?![A-Za-z0-9-])/g;
    while ((m = numFallbackRegex.exec(cleaned)) !== null) {
      const dist = minAnchorDist(m.index);
      if (dist <= 110) {
        addCandidate(m[1], Math.max(48, 76 - Math.floor(dist / 4)), m.index, m.index + m[0].length);
      }
    }

    const alphaFallbackRegex =
      /(?<![A-Za-z0-9-])(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,7}(?![A-Za-z0-9-])/g;
    while ((m = alphaFallbackRegex.exec(cleaned)) !== null) {
      const dist = minAnchorDist(m.index);
      if (dist <= 55) {
        addCandidate(m[0], Math.max(40, 64 - Math.floor(dist / 3)), m.index, m.index + m[0].length);
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aSix = /^\d{6}$/.test(a.code) ? 1 : 0;
      const bSix = /^\d{6}$/.test(b.code) ? 1 : 0;
      if (bSix !== aSix) return bSix - aSix;
      return a.index - b.index;
    });

    return candidates[0].score >= 58 ? candidates[0].code : null;
  }

  function decToHexId(decStr) {
    try {
      if (!decStr) return '';
      return BigInt(decStr).toString(16);
    } catch (e) {
      return decStr;
    }
  }

  function extractHexId(linkHref, tagId) {
    if (linkHref) {
      const match = linkHref.match(/[?&]message_id=([0-9a-fA-F]+)/);
      if (match && match[1]) return match[1];
    }
    if (tagId) {
      const parts = tagId.split(':');
      const last = parts[parts.length - 1];
      if (/^\d+$/.test(last)) {
        return decToHexId(last);
      }
      return last;
    }
    return 'msg_' + Math.random().toString(36).slice(2, 10);
  }

  function parseAtomFeed(xmlText, slotIndex, accountConfig = {}) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    if (doc.querySelector('parsererror')) {
      throw new Error('Invalid XML feed response');
    }

    const titleEl = doc.querySelector('feed > title');
    const titleText = titleEl ? titleEl.textContent : '';
    const emailMatch = titleText.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const email = emailMatch ? emailMatch[1].toLowerCase() : (accountConfig.email || `account_${slotIndex}@gmail.com`);

    const fullCountEl = doc.querySelector('feed > fullcount');
    const rawFullCount = fullCountEl ? parseInt(fullCountEl.textContent, 10) : 0;

    const entries = Array.from(doc.querySelectorAll('feed > entry'));
    const messages = entries.map((entry) => {
      const subject = (entry.querySelector('title')?.textContent || '(No subject)').trim();
      const summary = (entry.querySelector('summary')?.textContent || '').trim();
      const issued =
        entry.querySelector('modified')?.textContent ||
        entry.querySelector('issued')?.textContent ||
        new Date().toISOString();
      const linkEl = entry.querySelector('link');
      const linkHref = linkEl ? linkEl.getAttribute('href') : '';
      const tagId = entry.querySelector('id')?.textContent || '';
      const hexId = extractHexId(linkHref, tagId);

      const authorName = (entry.querySelector('author > name')?.textContent || '').trim();
      const authorEmail = (entry.querySelector('author > email')?.textContent || '').trim();

      return {
        id: `${email}:${hexId}`,
        threadId: hexId,
        accountEmail: email,
        accountSlot: slotIndex,
        accountType: 'session',
        subject: subject || '(No subject)',
        snippet: summary,
        otpCode: extractVerificationCode(subject, summary),
        senderName: authorName || authorEmail.split('@')[0] || 'Unknown Sender',
        senderEmail: authorEmail,
        timestamp: new Date(issued).getTime() || Date.now(),
        isoDate: issued,
        webUrl: `https://mail.google.com/mail/u/${slotIndex}/#inbox/${hexId}`,
        unread: true
      };
    });

    return {
      email,
      slotIndex,
      unreadCount: isNaN(rawFullCount) ? messages.length : rawFullCount,
      messages
    };
  }

  async function fetchSessionSlotFeed(slotIndex = 0, labelKey = 'inbox') {
    const feedSuffix = LABEL_FEEDS[labelKey] !== undefined ? LABEL_FEEDS[labelKey] : labelKey;
    const encodedLabel = feedSuffix ? `/${encodeURIComponent(feedSuffix)}` : '';
    const url = `https://mail.google.com/mail/u/${slotIndex}/feed/atom${encodedLabel}?_=${Date.now()}`;

    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Accept': 'application/atom+xml,application/xml,text/xml'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const text = await response.text();
    if (!text.includes('<feed') && !text.includes('</feed>')) {
      throw new Error('Not logged into Gmail for this slot');
    }

    return parseAtomFeed(text, slotIndex);
  }

  async function discoverSessionAccounts(maxSlots = 5, accountSettingsMap = {}) {
    const discovered = [];
    const seenEmails = new Set();

    const slotPromises = [];
    for (let slot = 0; slot < maxSlots; slot++) {
      slotPromises.push(
        (async () => {
          try {
            const prelim = await fetchSessionSlotFeed(slot, 'inbox');
            const customSetting = accountSettingsMap[prelim.email] || {};
            if (customSetting.disabled) return null;

            let result = prelim;
            if (customSetting.label && customSetting.label !== 'inbox') {
              try {
                result = await fetchSessionSlotFeed(slot, customSetting.label);
              } catch (_) {
                result = prelim;
              }
            }
            return result;
          } catch (_) {
            return null;
          }
        })()
      );
    }

    const results = await Promise.all(slotPromises);
    for (const res of results) {
      if (res && res.email && !seenEmails.has(res.email)) {
        seenEmails.add(res.email);
        discovered.push(res);
      }
    }

    return discovered;
  }

  const tokenCache = {};

  async function getSessionTokens(slotIndex, accountEmail) {
    const cached = tokenCache[accountEmail];
    if (cached && cached.at && cached.expiresAt > Date.now()) {
      return cached;
    }

    let atToken = null;
    let ikToken = cached?.ik || null;

    if (typeof browser !== 'undefined' && browser.cookies) {
      try {
        const cookies = await browser.cookies.getAll({ domain: 'mail.google.com', name: 'GMAIL_AT' });
        const slotPath = `/mail/u/${slotIndex}`;
        const exactCookie = cookies.find((c) => c.path && c.path.startsWith(slotPath)) || cookies[0];
        if (exactCookie && exactCookie.value) {
          atToken = exactCookie.value;
        }
      } catch (e) {
        console.warn('Cookie lookup warning:', e);
      }
    }

    if (!atToken || !ikToken) {
      try {
        const resp = await fetch(`https://mail.google.com/mail/u/${slotIndex}/?ui=2`, {
          method: 'GET',
          credentials: 'include'
        });
        if (resp.ok) {
          const html = await resp.text();
          if (accountEmail) {
            const escapedEmail = accountEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const ikRegex = new RegExp(`"([a-f0-9]{8,14})"\\s*,\\s*"${escapedEmail}"`, 'i');
            const ikMatch = html.match(ikRegex);
            if (ikMatch && ikMatch[1]) {
              ikToken = ikMatch[1];
            }
          }
          if (!ikToken) {
            const fallbackIk = html.match(/["']ik["']\s*:\s*["']([a-zA-Z0-9_-]{8,14})["']/);
            if (fallbackIk) ikToken = fallbackIk[1];
          }
          if (!atToken) {
            const atMatch = html.match(/GM_ACTION_TOKEN\s*=\s*["']([^"']+)["']/) ||
                            html.match(/["']at["']\s*:\s*["']([^"']{15,})["']/);
            if (atMatch && atMatch[1]) {
              atToken = atMatch[1];
            }
          }
        }

        if (!atToken && typeof browser !== 'undefined' && browser.cookies) {
          const cookiesAfter = await browser.cookies.getAll({ domain: 'mail.google.com', name: 'GMAIL_AT' });
          const slotPath = `/mail/u/${slotIndex}`;
          const exactCookie = cookiesAfter.find((c) => c.path && c.path.startsWith(slotPath)) || cookiesAfter[0];
          if (exactCookie && exactCookie.value) {
            atToken = exactCookie.value;
          }
        }
      } catch (e) {
        console.warn('Bootstrap token extraction warning:', e);
      }
    }

    const result = {
      at: atToken,
      ik: ikToken,
      expiresAt: Date.now() + 15 * 60 * 1000
    };
    if (accountEmail) {
      tokenCache[accountEmail] = result;
    }
    return result;
  }

  async function executeSessionAction(slotIndex, accountEmail, threadHexId, actionType) {
    const actionMap = {
      markRead: 'rd',
      markUnread: 'ur',
      deleteTrash: 'tr',
      archive: 'rc_^i',
      star: 'st',
      unstar: 'xst',
      spam: 'sp'
    };

    const actCode = actionMap[actionType] || actionType;
    const { at, ik } = await getSessionTokens(slotIndex, accountEmail);

    if (!at) {
      return { ok: false, reason: 'missing_at_token' };
    }

    const params = new URLSearchParams();
    params.set('ui', '2');
    if (ik) params.set('ik', ik);
    params.set('view', 'up');
    params.set('act', actCode);
    params.set('at', at);
    params.set('t', threadHexId);
    params.set('rt', 'j');

    const url = `https://mail.google.com/mail/u/${slotIndex}/?${params.toString()}`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
        },
        body: `t=${encodeURIComponent(threadHexId)}`
      });
      return { ok: response.ok, status: response.status };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  function isUnsafeEmailUrl(rawVal, attrName = '') {
    const compact = String(rawVal || '')
      .replace(/[\u0000-\u001F\u007F\s]+/g, '')
      .toLowerCase();
    if (!compact) return false;
    if (compact.startsWith('data:image/svg+xml')) {
      return true;
    }
    const schemeMatch = compact.match(/^([a-z][a-z0-9+.-]*):/);
    if (!schemeMatch) {
      return false;
    }
    const scheme = schemeMatch[1];
    const attr = String(attrName || '').toLowerCase();
    if (attr === 'src' || attr === 'srcset' || attr === 'poster' || attr === 'background') {
      if (scheme === 'http' || scheme === 'https' || scheme === 'cid') {
        return false;
      }
      if (scheme === 'data') {
        return !/^data:image\/(png|jpeg|jpg|gif|webp|bmp|x-icon|vnd\.microsoft\.icon)(;|,)/.test(compact);
      }
      return true;
    }
    if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel') {
      return false;
    }
    return true;
  }

  function sanitizeSrcset(rawVal) {
    const input = String(rawVal || '').trim();
    if (!input) return '';
    const safeCandidates = [];
    let i = 0;
    const len = input.length;
    while (i < len) {
      while (i < len && (input[i] === ',' || /\s/.test(input[i]))) i++;
      if (i >= len) break;
      const urlStart = i;
      const restLower = input.slice(i, i + 16).toLowerCase();
      if (restLower.startsWith('data:')) {
        while (i < len && !/\s/.test(input[i])) i++;
      } else {
        while (i < len && input[i] !== ',' && !/\s/.test(input[i])) i++;
      }
      const url = input.slice(urlStart, i);
      while (i < len && /\s/.test(input[i])) i++;
      const descStart = i;
      while (i < len && input[i] !== ',') i++;
      const descriptor = input.slice(descStart, i).trim();
      if (i < len && input[i] === ',') i++;

      if (!url || /[<>"']/.test(url) || isUnsafeEmailUrl(url, 'srcset')) {
        continue;
      }
      if (descriptor && !/^\d+(\.\d+)?[wx](\s+\d+(\.\d+)?[wx])*$/i.test(descriptor)) {
        continue;
      }
      safeCandidates.push(descriptor ? `${url} ${descriptor}` : url);
    }
    return safeCandidates.join(', ');
  }

  function sanitizeCssText(cssText) {
    return String(cssText || '')
      .replace(/(-webkit-|-moz-|-ms-)?user-select\s*:\s*none\s*(!important)?\s*;?/gi, '')
      .replace(/@import\b[^;]*;?/gi, '')
      .replace(/expression\s*\(/gi, 'invalid(')
      .replace(/javascript\s*:/gi, 'invalid:')
      .replace(/<\s*\/?\s*style\b/gi, '\\3c /style')
      .replace(/</g, '\\3c ');
  }

  function sanitizeDomNodeToTree(node, inForeignContent = false) {
    if (!node) return null;
    if (node.nodeType === 3) {
      const val = node.nodeValue || '';
      return val ? { t: 'text', v: val } : null;
    }
    if (node.nodeType !== 1) return null;
    const tag = String(node.tagName || '').toLowerCase();
    if (!tag || UNSAFE_EMAIL_TAGS.has(tag)) return null;

    const isForeign =
      inForeignContent ||
      tag === 'svg' ||
      tag === 'math' ||
      Boolean(node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml');

    if (tag === 'style') {
      if (isForeign) return null;
      const cleanedCss = sanitizeCssText(node.textContent || '');
      return {
        t: 'el',
        tag: 'style',
        attrs: {},
        c: cleanedCss ? [{ t: 'text', v: cleanedCss }] : []
      };
    }

    const attrs = {};
    if (node.attributes) {
      for (let i = 0; i < node.attributes.length; i++) {
        const attr = node.attributes[i];
        const attrName = String(attr.name || '').toLowerCase();
        if (!attrName || attrName.startsWith('on') || attrName === 'srcdoc') continue;

        let attrVal = String(attr.value || '');
        if (URL_ATTRS.has(attrName)) {
          if (isUnsafeEmailUrl(attrVal, attrName)) continue;
        }
        if (attrName === 'srcset') {
          attrVal = sanitizeSrcset(attrVal);
          if (!attrVal) continue;
        }
        if (attrName === 'style') {
          attrVal = sanitizeCssText(attrVal);
        }
        attrs[attr.name] = attrVal;
      }
    }

    const children = [];
    const childNodes = node.childNodes || [];
    for (let i = 0; i < childNodes.length; i++) {
      const childTree = sanitizeDomNodeToTree(childNodes[i], isForeign);
      if (childTree) children.push(childTree);
    }

    return { t: 'el', tag, attrs, c: children };
  }

  function sanitizeEmailRootToTree(rootEl) {
    if (!rootEl) {
      return { t: 'fragment', c: [] };
    }
    const children = [];
    const childNodes = rootEl.childNodes || [];
    for (let i = 0; i < childNodes.length; i++) {
      const childTree = sanitizeDomNodeToTree(childNodes[i]);
      if (childTree) children.push(childTree);
    }
    return { t: 'fragment', c: children };
  }

  function escapeHtmlAttr(val) {
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeHtmlText(val) {
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function serializeDomTreeToHtml(node, inRawTextTag = false, inForeign = false) {
    if (!node) return '';
    if (Array.isArray(node)) {
      return node.map((n) => serializeDomTreeToHtml(n, inRawTextTag, inForeign)).join('');
    }
    if (node.t === 'text') {
      return inRawTextTag ? String(node.v || '').replace(/</g, '\\3c ') : escapeHtmlText(node.v || '');
    }
    if (node.t === 'fragment') {
      return (node.c || []).map((n) => serializeDomTreeToHtml(n, false, inForeign)).join('');
    }
    if (node.t === 'el') {
      const tag = String(node.tag || '').toLowerCase();
      if (!tag || !/^[a-z][a-z0-9:-]*$/.test(tag) || UNSAFE_EMAIL_TAGS.has(tag)) return '';
      const isForeign = inForeign || tag === 'svg' || tag === 'math';
      if (isForeign && tag === 'style') return '';
      let attrStr = '';
      if (node.attrs && typeof node.attrs === 'object') {
        for (const [k, v] of Object.entries(node.attrs)) {
          if (!/^[a-z_:][a-z0-9_.:-]*$/i.test(k)) continue;
          const lowerK = k.toLowerCase();
          if (lowerK.startsWith('on') || lowerK === 'srcdoc') continue;
          if (URL_ATTRS.has(lowerK) && isUnsafeEmailUrl(v, lowerK)) continue;
          if (lowerK === 'srcset') {
            const cleanSrcset = sanitizeSrcset(v);
            if (!cleanSrcset) continue;
            attrStr += ` ${k}="${escapeHtmlAttr(cleanSrcset)}"`;
            continue;
          }
          attrStr += ` ${k}="${escapeHtmlAttr(v)}"`;
        }
      }
      const lt = String.fromCharCode(60);
      const gt = String.fromCharCode(62);
      const open = lt + tag + attrStr + gt;
      if (HTML5_VOID_TAGS.has(tag)) {
        return open;
      }
      const rawChildren = tag === 'style';
      const inner = (node.c || []).map((n) => serializeDomTreeToHtml(n, rawChildren, isForeign)).join('');
      return open + inner + lt + '/' + tag + gt;
    }
    return '';
  }

  function buildDomFromTree(doc, node, inSvg = false, inForeign = false) {
    const targetDoc = doc || global.document;
    if (!node) return targetDoc.createDocumentFragment();
    if (Array.isArray(node)) {
      const frag = targetDoc.createDocumentFragment();
      for (let i = 0; i < node.length; i++) {
        frag.appendChild(buildDomFromTree(targetDoc, node[i], inSvg, inForeign));
      }
      return frag;
    }
    if (node.t === 'fragment') {
      const frag = targetDoc.createDocumentFragment();
      const list = node.c || [];
      for (let i = 0; i < list.length; i++) {
        frag.appendChild(buildDomFromTree(targetDoc, list[i], inSvg, inForeign));
      }
      return frag;
    }
    if (node.t === 'text') {
      return targetDoc.createTextNode(String(node.v || ''));
    }
    if (node.t === 'el') {
      const tag = String(node.tag || '').toLowerCase();
      if (!tag || UNSAFE_EMAIL_TAGS.has(tag)) {
        return targetDoc.createDocumentFragment();
      }
      const isForeign = inForeign || inSvg || tag === 'svg' || tag === 'math';
      if (isForeign && tag === 'style') {
        return targetDoc.createDocumentFragment();
      }
      const nextSvg = inSvg || tag === 'svg';
      const el = nextSvg
        ? targetDoc.createElementNS('http://www.w3.org/2000/svg', tag)
        : targetDoc.createElement(tag);
      if (node.attrs && typeof node.attrs === 'object') {
        for (const [k, v] of Object.entries(node.attrs)) {
          const lowerK = k.toLowerCase();
          if (lowerK.startsWith('on') || lowerK === 'srcdoc') continue;
          if (URL_ATTRS.has(lowerK) && isUnsafeEmailUrl(v, lowerK)) continue;
          if (lowerK === 'srcset') {
            const cleanSrcset = sanitizeSrcset(v);
            if (!cleanSrcset) continue;
            el.setAttribute(k, cleanSrcset);
            continue;
          }
          el.setAttribute(k, String(v));
        }
      }
      const list = node.c || [];
      for (let i = 0; i < list.length; i++) {
        el.appendChild(buildDomFromTree(targetDoc, list[i], nextSvg, isForeign));
      }
      return el;
    }
    return targetDoc.createDocumentFragment();
  }

  function blocksToDomTree(blocks = [], wrapperAttrs = { style: 'line-height:1.65;' }) {
    const children = [];
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      if (!blk) continue;
      if (blk.tag === 'ul' && Array.isArray(blk.items)) {
        const liNodes = blk.items.map((itemText) => ({
          t: 'el',
          tag: 'li',
          attrs: {},
          c: [{ t: 'text', v: String(itemText || '') }]
        }));
        children.push({ t: 'el', tag: 'ul', attrs: {}, c: liNodes });
        continue;
      }
      const tag = blk.tag === 'div' ? 'div' : 'p';
      const inlineChildren = [];
      if (Array.isArray(blk.runs)) {
        for (let r = 0; r < blk.runs.length; r++) {
          const run = blk.runs[r];
          if (!run) continue;
          if (run.br) {
            inlineChildren.push({ t: 'el', tag: 'br', attrs: {}, c: [] });
          } else if (run.tag) {
            inlineChildren.push({
              t: 'el',
              tag: run.tag,
              attrs: run.attrs || {},
              c: [{ t: 'text', v: String(run.text || '') }]
            });
          } else if (run.text !== undefined) {
            inlineChildren.push({ t: 'text', v: String(run.text) });
          }
        }
      } else if (blk.text !== undefined) {
        inlineChildren.push({ t: 'text', v: String(blk.text) });
      }
      children.push({ t: 'el', tag, attrs: blk.attrs || {}, c: inlineChildren });
    }
    return {
      t: 'el',
      tag: 'div',
      attrs: wrapperAttrs || {},
      c: children
    };
  }

  function renderEmailContent(containerEl, contentObj = {}) {
    if (!containerEl) return;
    const doc = containerEl.ownerDocument || global.document;
    if (contentObj && contentObj.domTree) {
      containerEl.replaceChildren(buildDomFromTree(doc, contentObj.domTree));
      return;
    }
    const fallbackTree = blocksToDomTree(
      [{ tag: 'p', text: (contentObj && contentObj.plainText) || 'No preview available.' }],
      { class: 'pm-reader-fallback-body' }
    );
    containerEl.replaceChildren(buildDomFromTree(doc, fallbackTree));
  }

  function sanitizeRawHtmlFragmentToTree(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(rawHtml || ''), 'text/html');
    doc.querySelectorAll('script, meta, iframe, object, embed, link, base, applet, frame, frameset, foreignobject, noscript, animate, animateMotion, animatemotion, animateTransform, animatetransform, set, discard, svg style, math style').forEach((el) => el.remove());

    if (!doc.body) {
      return {
        domTree: { t: 'fragment', c: [] },
        html: '',
        plainText: ''
      };
    }

    doc.body.querySelectorAll('a').forEach((a) => {
      let href = a.getAttribute('href') || '';
      if (isUnsafeEmailUrl(href, 'href')) {
        a.removeAttribute('href');
        return;
      }
      if (href.startsWith('//')) {
        href = 'https:' + href;
        a.setAttribute('href', href);
      } else if (href.startsWith('/')) {
        href = 'https://mail.google.com' + href;
        a.setAttribute('href', href);
      }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });

    doc.body.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (isUnsafeEmailUrl(src, 'src')) {
        img.removeAttribute('src');
        return;
      }
      if (src.startsWith('//')) {
        img.setAttribute('src', 'https:' + src);
      } else if (src.startsWith('/')) {
        img.setAttribute('src', 'https://mail.google.com' + src);
      }
    });

    doc.body.querySelectorAll('[srcset]').forEach((el) => {
      const cleaned = sanitizeSrcset(el.getAttribute('srcset') || '');
      if (cleaned) el.setAttribute('srcset', cleaned);
      else el.removeAttribute('srcset');
    });

    const domTree = sanitizeEmailRootToTree(doc.body);
    const plainText = (doc.body.innerText || doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      domTree,
      html: serializeDomTreeToHtml(domTree),
      plainText
    };
  }

  async function fetchFullEmailContent(message) {
    if (message && message.isDemo) {
      const domTree = Array.isArray(message.demoBlocks)
        ? blocksToDomTree(message.demoBlocks, { style: 'line-height:1.65;' })
        : blocksToDomTree([{ tag: 'p', text: message.fullText || message.snippet || '' }], { style: 'line-height:1.65;' });
      return {
        domTree,
        html: serializeDomTreeToHtml(domTree),
        plainText: message.fullText || message.snippet || ''
      };
    }

    if (message && message.accountType === 'oauth' && message.oauthAccessToken) {
      return fetchOAuthMessageBody(message.threadId, message.oauthAccessToken);
    }

    const slot = (message && message.accountSlot) || 0;
    const { ik } = await getSessionTokens(slot, message && message.accountEmail);

    if (ik && message) {
      try {
        const ptUrl = `https://mail.google.com/mail/u/${slot}/?ui=2&ik=${encodeURIComponent(ik)}&view=pt&search=all&th=${encodeURIComponent(message.threadId)}&_=${Date.now()}`;
        const resp = await fetch(ptUrl, { credentials: 'include', cache: 'no-store' });
        if (resp.ok) {
          const rawHtml = await resp.text();
          const cleaned = sanitizeGmailPrintHtml(rawHtml, message.subject || '');
          if (cleaned && cleaned.plainText.length > 10) {
            return cleaned;
          }
        }
      } catch (e) {
        console.warn('Print view fetch fallback:', e);
      }
    }

    const fallbackText = (message && message.snippet) || 'No preview available.';
    const fallbackTree = blocksToDomTree(
      [{ tag: 'p', text: fallbackText }],
      { class: 'pm-reader-fallback-body' }
    );
    return {
      domTree: fallbackTree,
      html: serializeDomTreeToHtml(fallbackTree),
      plainText: (message && message.snippet) || ''
    };
  }

  /**
   * Clean and sanitize Gmail's Print View HTML safely using pure DOM nodes.
   */
  function sanitizeGmailPrintHtml(rawHtml, subject = '') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');

    doc.querySelectorAll('script, meta, iframe, object, embed, link, base, applet, frame, frameset, foreignobject, noscript, animate, animateMotion, animatemotion, animateTransform, animatetransform, set, discard, svg style, math style').forEach((el) => el.remove());

    let bodyContainer = doc.querySelector('.bodycontainer') || doc.body;
    if (!bodyContainer) return null;

    let latestMessageText = '';
    let threadOtpCode = null;
    const mainContent = bodyContainer.querySelector('.maincontent');
    if (mainContent) {
      Array.from(mainContent.children).forEach((child) => {
        if (child.tagName === 'HR') {
          child.remove();
        } else if (child.tagName === 'TABLE' && !child.classList.contains('message')) {
          child.remove();
        }
      });

      const msgTables = Array.from(mainContent.querySelectorAll('table.message'));
      msgTables.forEach((msgTable) => {
        const rows = Array.from(msgTable.querySelectorAll(':scope > tbody > tr, :scope > tr'));
        if (rows.length >= 2) {
          for (let i = 0; i < rows.length - 1; i++) {
            rows[i].remove();
          }
        }
      });

      if (msgTables.length > 0) {
        for (let i = msgTables.length - 1; i >= 0; i--) {
          const tblStructured = extractReadableEmailText(msgTables[i]);
          const tblFlat = tblStructured.replace(/\s+/g, ' ').trim();
          if (i === msgTables.length - 1) {
            latestMessageText = tblStructured || tblFlat;
          }
          if (!threadOtpCode && tblStructured) {
            threadOtpCode = extractVerificationCode(subject || '', tblStructured);
          }
        }
        if (msgTables.length > 1) {
          for (let i = msgTables.length - 1; i >= 0; i--) {
            mainContent.appendChild(msgTables[i]);
          }
        }
      }

      bodyContainer = mainContent;
    }

    let unsubscribeUrl = null;
    bodyContainer.querySelectorAll('a').forEach((a) => {
      let href = a.getAttribute('href') || '';
      if (isUnsafeEmailUrl(href, 'href')) {
        a.removeAttribute('href');
        return;
      }
      if (href.startsWith('//')) {
        href = 'https:' + href;
        a.setAttribute('href', href);
      } else if (href.startsWith('/')) {
        href = 'https://mail.google.com' + href;
        a.setAttribute('href', href);
      }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');

      const linkText = (a.textContent || '').trim().toLowerCase();
      if (
        !unsubscribeUrl &&
        href.startsWith('http') &&
        (linkText.includes('unsubscribe') ||
          linkText.includes('opt out') ||
          linkText.includes('opt-out') ||
          linkText.includes('email preferences') ||
          linkText.includes('manage subscriptions') ||
          /unsubscribe|optout|opt-out/i.test(href))
      ) {
        unsubscribeUrl = href;
      }
    });

    bodyContainer.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (isUnsafeEmailUrl(src, 'src')) {
        img.removeAttribute('src');
        return;
      }
      if (src.startsWith('//')) {
        img.setAttribute('src', 'https:' + src);
      } else if (src.startsWith('/')) {
        img.setAttribute('src', 'https://mail.google.com' + src);
      }
    });

    bodyContainer.querySelectorAll('[srcset]').forEach((el) => {
      const cleaned = sanitizeSrcset(el.getAttribute('srcset') || '');
      if (cleaned) el.setAttribute('srcset', cleaned);
      else el.removeAttribute('srcset');
    });

    bodyContainer.querySelectorAll('[style*="user-select"]').forEach((el) => {
      const st = el.getAttribute('style') || '';
      el.setAttribute('style', sanitizeCssText(st));
    });
    bodyContainer.querySelectorAll('style').forEach((styleEl) => {
      if (styleEl.textContent) {
        styleEl.textContent = sanitizeCssText(styleEl.textContent);
      }
    });

    const fullThreadStructured = extractReadableEmailText(bodyContainer);
    const plainText = latestMessageText || fullThreadStructured;
    const latestSnippet = plainText.replace(/\s+/g, ' ').trim().slice(0, 220);

    const otpCode = threadOtpCode || extractVerificationCode(subject || '', plainText);
    const domTree = sanitizeEmailRootToTree(bodyContainer);

    return {
      domTree,
      html: serializeDomTreeToHtml(domTree),
      plainText,
      latestSnippet,
      unsubscribeUrl,
      otpCode
    };
  }

  async function launchLocalGoogleOAuth(clientId) {
    if (!clientId) {
      throw new Error('Please provide a Google OAuth Client ID or use the Instant Google Account Sign-In button.');
    }
    if (typeof browser === 'undefined' || !browser.identity) {
      throw new Error('browser.identity API is not available.');
    }

    const redirectUri = browser.identity.getRedirectURL();
    const scopes = [
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile'
    ].join(' ');

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId.trim());
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('prompt', 'select_account consent');

    const responseUrl = await browser.identity.launchWebAuthFlow({
      url: authUrl.toString(),
      interactive: true
    });

    const hashParams = new URLSearchParams(responseUrl.split('#')[1] || '');
    const accessToken = hashParams.get('access_token');
    const expiresIn = parseInt(hashParams.get('expires_in') || '3600', 10);

    if (!accessToken) {
      throw new Error('No access_token returned from Google OAuth flow.');
    }

    const profileResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!profileResp.ok) {
      throw new Error('Failed to fetch Google user profile.');
    }
    const profile = await profileResp.json();

    return {
      email: profile.email.toLowerCase(),
      name: profile.name || profile.email.split('@')[0],
      picture: profile.picture || '',
      accessToken,
      expiresAt: Date.now() + expiresIn * 1000,
      accountType: 'oauth'
    };
  }

  async function fetchOAuthAccountFeed(oauthAccount) {
    const headers = { Authorization: `Bearer ${oauthAccount.accessToken}` };
    const listResp = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?q=is:unread+in:inbox&maxResults=20',
      { headers }
    );
    if (!listResp.ok) {
      throw new Error(`OAuth Gmail API HTTP ${listResp.status}`);
    }
    const listData = await listResp.json();
    const rawItems = listData.messages || [];

    const detailed = await Promise.all(
      rawItems.slice(0, 15).map(async (item) => {
        try {
          const msgResp = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
            { headers }
          );
          if (!msgResp.ok) return null;
          const msgData = await msgResp.json();
          const hdrs = msgData.payload?.headers || [];
          const getHdr = (name) => hdrs.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

          const fromRaw = getHdr('From');
          const emailMatch = fromRaw.match(/<([^>]+)>/);
          const senderEmail = emailMatch ? emailMatch[1] : fromRaw;
          const senderName = fromRaw.replace(/<[^>]+>/, '').replace(/"/g, '').trim() || senderEmail;

          return {
            id: `${oauthAccount.email}:${item.id}`,
            threadId: item.threadId || item.id,
            messageId: item.id,
            accountEmail: oauthAccount.email,
            accountSlot: 0,
            accountType: 'oauth',
            oauthAccessToken: oauthAccount.accessToken,
            subject: getHdr('Subject') || '(No subject)',
            snippet: msgData.snippet || '',
            senderName,
            senderEmail,
            timestamp: parseInt(msgData.internalDate || Date.now(), 10),
            isoDate: new Date(parseInt(msgData.internalDate || Date.now(), 10)).toISOString(),
            webUrl: `https://mail.google.com/mail/u/${encodeURIComponent(oauthAccount.email)}/#inbox/${item.threadId || item.id}`,
            unread: true
          };
        } catch (_) {
          return null;
        }
      })
    );

    const validMessages = detailed.filter(Boolean);
    return {
      email: oauthAccount.email,
      slotIndex: oauthAccount.email,
      accountType: 'oauth',
      unreadCount: listData.resultSizeEstimate || validMessages.length,
      messages: validMessages
    };
  }

  async function fetchOAuthMessageBody(messageId, accessToken) {
    const resp = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!resp.ok) throw new Error('Failed to fetch OAuth message body');
    const data = await resp.json();

    function findPart(payload, mime) {
      if (!payload) return null;
      if (payload.mimeType === mime && payload.body?.data) {
        return payload.body.data;
      }
      if (payload.parts) {
        for (const p of payload.parts) {
          const found = findPart(p, mime);
          if (found) return found;
        }
      }
      return null;
    }

    function decodeBase64Url(str) {
      try {
        const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
        return decodeURIComponent(
          atob(base64)
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        );
      } catch (e) {
        return '';
      }
    }

    const htmlData = findPart(data.payload, 'text/html');
    const textData = findPart(data.payload, 'text/plain');
    const decodedText = textData ? decodeBase64Url(textData) : '';
    const plainText = decodedText || data.snippet || '';

    let domTree;
    let html;
    if (htmlData) {
      const sanitized = sanitizeRawHtmlFragmentToTree(decodeBase64Url(htmlData));
      domTree = sanitized.domTree;
      html = sanitized.html;
    } else {
      domTree = blocksToDomTree([{ tag: 'p', text: plainText || 'No preview available.' }], { class: 'pm-reader-fallback-body' });
      html = serializeDomTreeToHtml(domTree);
    }

    const otpCode = extractVerificationCode('', plainText);
    return { domTree, html, plainText, otpCode };
  }

  async function executeOAuthAction(oauthAccount, messageId, actionType) {
    const headers = {
      Authorization: `Bearer ${oauthAccount.accessToken}`,
      'Content-Type': 'application/json'
    };

    if (actionType === 'deleteTrash') {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/trash`, {
        method: 'POST',
        headers
      });
      return { ok: r.ok };
    }

    const body = { addLabelIds: [], removeLabelIds: [] };
    if (actionType === 'markRead') body.removeLabelIds.push('UNREAD');
    if (actionType === 'markUnread') body.addLabelIds.push('UNREAD');
    if (actionType === 'archive') body.removeLabelIds.push('INBOX');
    if (actionType === 'star') body.addLabelIds.push('STARRED');
    if (actionType === 'unstar') body.removeLabelIds.push('STARRED');
    if (actionType === 'spam') {
      body.addLabelIds.push('SPAM');
      body.removeLabelIds.push('INBOX');
    }

    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });
    return { ok: r.ok };
  }

  function encodeBase64UrlUtf8(str) {
    const utf8Bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binary += String.fromCharCode(utf8Bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function sendEmailDirect(payload = {}, oauthAccount = null) {
    const {
      accountEmail = '',
      to = '',
      cc = '',
      bcc = '',
      subject = '',
      body = '',
      threadId = '',
      isDemo = false
    } = payload;

    if (!to || !to.trim()) {
      return { ok: false, error: 'Please enter a recipient email address.' };
    }

    if (isDemo) {
      return { ok: true, method: 'demo' };
    }

    if (oauthAccount && oauthAccount.accessToken) {
      try {
        const mimeLines = [
          `From: ${accountEmail || oauthAccount.email}`,
          `To: ${to.trim()}`
        ];
        if (cc && cc.trim()) mimeLines.push(`Cc: ${cc.trim()}`);
        if (bcc && bcc.trim()) mimeLines.push(`Bcc: ${bcc.trim()}`);
        mimeLines.push(`Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(subject || '(No subject)')))}?=`);
        mimeLines.push('MIME-Version: 1.0');
        mimeLines.push('Content-Type: text/plain; charset="UTF-8"');
        mimeLines.push('Content-Transfer-Encoding: 8bit');
        mimeLines.push('');
        mimeLines.push(body || '');

        const raw = encodeBase64UrlUtf8(mimeLines.join('\r\n'));
        const reqBody = { raw };
        if (threadId) reqBody.threadId = threadId;

        const oauthResp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${oauthAccount.accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(reqBody)
        });
        if (oauthResp.ok) {
          return { ok: true, method: 'oauth' };
        }
      } catch (e) {
        console.warn('OAuth direct send fallback to session:', e);
      }
    }

    return {
      ok: false,
      reason: 'use_first_party_composer',
      error: 'Delegating to first-party Gmail Compose engine'
    };
  }

  function getSampleAccountsData() {
    const now = Date.now();
    return [
      {
        email: 'studio@warmcraft.design',
        nickname: 'Design Studio',
        slotIndex: 0,
        accountType: 'demo',
        color: '#D95032',
        unreadCount: 3,
        messages: [
          {
            id: 'demo:1',
            threadId: '18f9a1001',
            accountEmail: 'studio@warmcraft.design',
            accountSlot: 0,
            accountType: 'demo',
            isDemo: true,
            subject: ' Ceramic glaze samples & linen swatches for Friday',
            snippet: 'Hi! I left the new warm terracotta and sage linen samples on the studio table. Let me know which background texture feels coziest to you!',
            fullText: 'Hi! I left the new warm terracotta and sage linen samples on the studio table. We tested eight different natural paper palettes and made sure none of them look cold or sci-fi. Let me know which background texture feels coziest to you!',
            demoBlocks: [
              { tag: 'p', runs: [{ text: 'Hi there,' }] },
              {
                tag: 'p',
                runs: [
                  { text: 'I left the new ' },
                  { tag: 'strong', text: 'warm terracotta' },
                  { text: ' and ' },
                  { tag: 'strong', text: 'botanical sage linen' },
                  { text: ' samples on the studio table this morning.' }
                ]
              },
              {
                tag: 'p',
                runs: [
                  { text: 'We tested all eight natural paper palettes and illustrated backgrounds so you can switch between them anytime with a single click. Everything stays 100% locally in your browser with zero external servers.' }
                ]
              },
              {
                tag: 'p',
                runs: [
                  { text: 'Warmly,' },
                  { br: true },
                  { tag: 'strong', text: 'Clara Vance' },
                  { br: true },
                  { text: 'Material & Tactile Design Lead' }
                ]
              }
            ],
            senderName: 'Clara Vance',
            senderEmail: 'clara@warmcraft.design',
            timestamp: now - 8 * 60 * 1000,
            unread: true,
            starred: true,
            webUrl: 'https://mail.google.com/mail/u/0/#inbox'
          },
          {
            id: 'demo:2',
            threadId: '18f9a1002',
            accountEmail: 'studio@warmcraft.design',
            accountSlot: 0,
            accountType: 'demo',
            isDemo: true,
            subject: 'Your artisan roast order #4082 has shipped',
            snippet: 'Good news! Your bag of single-origin Ethiopian Yirgacheffe whole bean coffee has been roasted this morning and is on its way.',
            fullText: 'Good news! Your bag of single-origin Ethiopian Yirgacheffe whole bean coffee was roasted this morning and is on its way. Expected delivery: Tomorrow by 2:00 PM.',
            demoBlocks: [
              { tag: 'p', runs: [{ text: 'Good morning!' }] },
              {
                tag: 'p',
                runs: [
                  { text: 'Your bag of single-origin ' },
                  { tag: 'strong', text: 'Ethiopian Yirgacheffe' },
                  { text: ' whole bean coffee was roasted two hours ago and is on its way to you.' }
                ]
              },
              {
                tag: 'ul',
                items: [
                  'Roast Level: Medium-Light Honey Process',
                  'Tasting Notes: Bergamot, Peach, Warm Jasmine',
                  'Expected Arrival: Tomorrow afternoon'
                ]
              },
              {
                tag: 'p',
                runs: [
                  { text: 'Enjoy your brew,' },
                  { br: true },
                  { tag: 'strong', text: 'Hearthside Roasters' }
                ]
              }
            ],
            senderName: 'Hearthside Coffee',
            senderEmail: 'orders@hearthside.coffee',
            timestamp: now - 42 * 60 * 1000,
            unread: true,
            starred: false,
            webUrl: 'https://mail.google.com/mail/u/0/#inbox'
          },
          {
            id: 'demo:3',
            threadId: '18f9a1003',
            accountEmail: 'studio@warmcraft.design',
            accountSlot: 0,
            accountType: 'demo',
            isDemo: true,
            subject: 'Weekend botanical garden passes attached',
            snippet: 'Here are two passes for the Saturday morning conservatory walk. Don’t forget to bring your sketchbook!',
            fullText: 'Here are two passes for the Saturday morning conservatory walk at 10:00 AM. The Japanese maple courtyard is in full autumn color right now. Don’t forget to bring your sketchbook!',
            demoBlocks: [
              { tag: 'p', runs: [{ text: 'Hey!' }] },
              {
                tag: 'p',
                runs: [
                  { text: 'Here are our two passes for the Saturday morning conservatory walk at 10:00 AM. The Japanese maple courtyard and glasshouse ferns look incredible right now.' }
                ]
              },
              {
                tag: 'p',
                runs: [
                  { text: 'See you by the fountain!' },
                  { br: true },
                  { tag: 'strong', text: 'Liam' }
                ]
              }
            ],
            senderName: 'Liam Mercer',
            senderEmail: 'liam.mercer@botanical.org',
            timestamp: now - 3 * 3600 * 1000,
            unread: true,
            starred: false,
            webUrl: 'https://mail.google.com/mail/u/0/#inbox'
          }
        ]
      },
      {
        email: 'personal.journal@gmail.com',
        nickname: 'Personal Inbox',
        slotIndex: 1,
        accountType: 'demo',
        color: '#2E6F53',
        unreadCount: 2,
        messages: [
          {
            id: 'demo:4',
            threadId: '18f9a1004',
            accountEmail: 'personal.journal@gmail.com',
            accountSlot: 1,
            accountType: 'demo',
            isDemo: true,
            subject: 'Flight itinerary to Florence & Siena',
            snippet: 'Booking confirmed! Departure Oct 28 at 09:40 AM. Window seat 14A reserved on both legs.',
            fullText: 'Booking confirmed! Your autumn trip to Florence and Siena is all set. Departure October 28 at 09:40 AM, window seat 14A reserved.',
            demoBlocks: [
              { tag: 'p', runs: [{ text: 'Buongiorno!' }] },
              {
                tag: 'p',
                runs: [
                  { text: 'Your reservation to ' },
                  { tag: 'strong', text: 'Florence (FLR)' },
                  { text: ' is confirmed.' }
                ]
              },
              {
                tag: 'p',
                runs: [
                  { tag: 'strong', text: 'Seat:' },
                  { text: ' 14A (Window)' },
                  { br: true },
                  { tag: 'strong', text: 'Villa Check-in:' },
                  { text: ' 3:00 PM in San Gimignano' }
                ]
              }
            ],
            senderName: 'Viajero Travel',
            senderEmail: 'concierge@viajero.travel',
            timestamp: now - 6 * 3600 * 1000,
            unread: true,
            starred: true,
            webUrl: 'https://mail.google.com/mail/u/1/#inbox'
          },
          {
            id: 'demo:5',
            threadId: '18f9a1005',
            accountEmail: 'personal.journal@gmail.com',
            accountSlot: 1,
            accountType: 'demo',
            isDemo: true,
            subject: 'Book club notes: The Wind-Up Bird Chronicle',
            snippet: 'We are meeting at the corner bakery this Thursday at 6:30 PM. Cinnamon rolls are on me!',
            fullText: 'We are meeting at the corner bakery this Thursday at 6:30 PM to talk about chapters 12 through 18. Cinnamon rolls are on me!',
            demoBlocks: [
              { tag: 'p', runs: [{ text: 'Hi everyone,' }] },
              {
                tag: 'p',
                runs: [
                  { text: 'Just a cozy reminder that we’re meeting at ' },
                  { tag: 'strong', text: 'Tartine & Tea' },
                  { text: ' this Thursday at 6:30 PM. Fresh cardamom and cinnamon knots are on me!' }
                ]
              },
              {
                tag: 'p',
                runs: [
                  { text: 'Best,' },
                  { br: true },
                  { tag: 'strong', text: 'Nora' }
                ]
              }
            ],
            senderName: 'Nora Lindqvist',
            senderEmail: 'nora@bookclub.local',
            timestamp: now - 19 * 3600 * 1000,
            unread: true,
            starred: false,
            webUrl: 'https://mail.google.com/mail/u/1/#inbox'
          }
        ]
      }
    ];
  }

  const gmailClientApi = {
    ACCOUNT_COLORS,
    LABEL_FEEDS,
    extractVerificationCode,
    fetchSessionSlotFeed,
    discoverSessionAccounts,
    getSessionTokens,
    executeSessionAction,
    fetchFullEmailContent,
    sanitizeGmailPrintHtml,
    sanitizeRawHtmlFragmentToTree,
    renderEmailContent,
    buildDomFromTree,
    blocksToDomTree,
    serializeDomTreeToHtml,
    launchLocalGoogleOAuth,
    fetchOAuthAccountFeed,
    executeOAuthAction,
    sendEmailDirect,
    getSampleAccountsData
  };

  global.PocketMailGmailClient = gmailClientApi;
  global.FoxHubGmailClient = gmailClientApi;
})(typeof window !== 'undefined' ? window : this);
