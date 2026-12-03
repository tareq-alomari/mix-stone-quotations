// supabase-client.js — مزود بيانات Supabase لتطبيق مكس ستون
// يُجلب بعد مكتبة @supabase/supabase-js من CDN.
// يدعم العمل مع Supabase إذا تُوفر الإعدادات، otherwise يسقط إلى localStorage تلقائياً.

(function() {
  'use strict';

  var SUPABASE_URL = '';
  var SUPABASE_ANON_KEY = '';
  var sb = null;
  var USE_SUPABASE = false;
  var readyListeners = [];

  function readConfig() {
    var el = document.getElementById('supabase-config');
    if (el) {
      SUPABASE_URL = el.getAttribute('data-supabase-url') || '';
      SUPABASE_ANON_KEY = el.getAttribute('data-supabase-key') || '';
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase) {
      try {
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        USE_SUPABASE = true;
        console.log('[Supabase] متصل ومهيأ');
      } catch (e) {
        console.warn('[Supabase] فشل التهيئة:', e.message);
      }
    } else {
      console.log('[Supabase] غير مهيأ — يُستخدم localStorage كبديل');
    }
    readyListeners.forEach(function(cb) { try { cb(USE_SUPABASE); } catch(e) {} });
    readyListeners = [];
  }

  function onReady(cb) {
    if (USE_SUPABASE) { cb(true); }
    else { readyListeners.push(cb); }
  }

  // ── المصادقة (Supabase Auth باستخدام البريد الإلكتروني) ──
  // نحن نستخدم "اسم المستخدم@mixstone.local" كبريد إلكتروني داخلي لأن Supabase Auth يعتمد على الإيميل.

  async function sbSignUp(username, password) {
    if (!USE_SUPABASE) throw new Error('Supabase غير مهيأ');
    var { data, error } = await sb.auth.signUp({
      email: username + '@mixstone.local',
      password: password,
      options: { data: { username: username } }
    });
    if (error) throw error;
    return { user: data.user, session: data.session };
  }

  async function sbSignIn(username, password) {
    if (!USE_SUPABASE) throw new Error('Supabase غير مهيأ');
    var { data, error } = await sb.auth.signInWithPassword({
      email: username + '@mixstone.local',
      password: password
    });
    if (error) throw error;
    return { user: data.user, session: data.session };
  }

  async function sbSignOut() {
    if (!USE_SUPABASE) return { error: null };
    var { error } = await sb.auth.signOut();
    return { error: error };
  }

  async function sbGetSession() {
    if (!USE_SUPABASE) return { data: { session: null, user: null } };
    var { data } = await sb.auth.getSession();
    return data;
  }

  function sbOnAuthStateChange(callback) {
    if (!USE_SUPABASE) {
      return { data: { subscription: { unsubscribe: function(){} } } };
    }
    return sb.auth.onAuthStateChange(callback);
  }

  function sbCurrentUserId() {
    if (!USE_SUPABASE || !sb) return null;
    var session = sb.auth.getData ? null : null;
    try {
      var user = sb.auth.user();
      return user ? user.id : null;
    } catch (e) { return null; }
  }

  // ── البيانات ──

  // تحميل كل بيانات المستخدم من Supabase وإعادتها ككائن S متوافق مع هيكل التطبيق الحالي
  async function sbLoadUserData(userId) {
    if (!USE_SUPABASE) return null;

    var quotesRes = await sb
      .from('quotes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (quotesRes.error) throw quotesRes.error;

    var settingsRes = await sb
      .from('app_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (settingsRes.error && settingsRes.error.code !== 'PGRST116') throw settingsRes.error;

    var signersRes = await sb
      .from('signers')
      .select('*')
      .eq('user_id', userId);
    if (signersRes.error) throw signersRes.error;

    var S = {
      quotes: (quotesRes.data || []).map(function(q) {
        return Object.assign({}, q.data || {}, {
          id: q.doc_no,
          rev: q.rev,
          type: q.doc_type,
          status: q.status,
          signer: q.signer,
          apDate: q.ap_date,
          date: q.date,
          client: q.client,
          rep: q.rep,
          site: q.site,
          proj: q.project,
          el: q.element,
          terms: q.terms,
          created_at: q.created_at,
          updated_at: q.updated_at
        });
      }),
      reps: (settingsRes.data && settingsRes.data.data && settingsRes.data.data.reps) ? settingsRes.data.data.reps : ["السيد وادي","مندوب 2","مندوب 3"],
      signers: (signersRes.data || []).map(function(s) { return { n: s.name, img: s.image_url }; }),
      font: (settingsRes.data && settingsRes.data.data && settingsRes.data.data.font !== undefined) ? settingsRes.data.data.font : 3,
      tfont: (settingsRes.data && settingsRes.data.data && settingsRes.data.data.tfont !== undefined) ? settingsRes.data.data.tfont : 3,
      fv2: 1,
      seq: (settingsRes.data && settingsRes.data.data && settingsRes.data.data.seq) ? settingsRes.data.data.seq : {},
      lastBackup: (settingsRes.data && settingsRes.data.data && settingsRes.data.data.lastBackup) ? settingsRes.data.data.lastBackup : null
    };

    seqInitForS(S);
    return S;
  }

  function seqInitForS(S) {
    S.seq = S.seq || {};
    S.reps = S.reps || ["السيد وادي","مندوب 2","مندوب 3"];
    if (!S.fv2) { S.font = 3; S.tfont = 3; S.fv2 = 1; }
    S.signers = S.signers || [];
    S.quotes = S.quotes || [];
    S.quotes.forEach(function(q) {
      var m = q.id.match(/^(QT|PY)-(\d+)-(\d+)$/);
      if (m) {
        var k = m[1] == "PY" ? "PY" + m[2] : m[2];
        var n = +m[3];
        S.seq[k] = Math.max(S.seq[k] || 0, n);
      }
    });
  }

  // حفظ كل بيانات المستخدم إلى Supabase
  async function sbSaveUserData(userId, S) {
    if (!USE_SUPABASE) return false;

    var settingsData = {
      reps: S.reps || ["السيد وادي","مندوب 2","مندوب 3"],
      font: S.font,
      tfont: S.tfont,
      seq: S.seq || {},
      lastBackup: S.lastBackup || null,
      updated_at: new Date().toISOString()
    };

    var { error: sErr } = await sb
      .from('app_settings')
      .upsert({ user_id: userId, data: settingsData }, { onConflict: 'user_id' });
    if (sErr) throw sErr;

    // التواقيع: نحدث بناءً على القائمة الحالية
    await sb.from('signers').delete().eq('user_id', userId);
    if (S.signers && S.signers.length) {
      var signersRows = S.signers.map(function(s) {
        return { user_id: userId, name: s.n, image_url: s.img || '' };
      });
      var { error: sgErr } = await sb.from('signers').insert(signersRows);
      if (sgErr) throw sgErr;
    }

    // العروض
    if (S.quotes && S.quotes.length) {
      for (var i = 0; i < S.quotes.length; i++) {
        var q = S.quotes[i];
        var data = Object.assign({}, q);
        delete data.id; delete data.rev; delete data.type; delete data.status;
        delete data.signer; delete data.apDate; delete data.date;
        delete data.client; delete data.rep; delete data.site;
        delete data.proj; delete data.el; delete data.terms;
        delete data.created_at; delete data.updated_at;

        var row = {
          user_id: userId,
          doc_no: q.id,
          doc_type: q.type || 'توريد',
          rev: q.rev || 0,
          client: q.client || '',
          rep: q.rep || '',
          site: q.site || null,
          project: q.proj || null,
          element: q.el || null,
          date: q.date || new Date().toISOString().slice(0,10),
          status: q.status || 'مؤقت',
          signer: q.signer || null,
          ap_date: q.apDate || null,
          terms: q.terms || null,
          data: data
        };

        var { error: qErr } = await sb
          .from('quotes')
          .upsert(row, { onConflict: 'user_id,doc_no,rev' });
        if (qErr) throw qErr;
      }
    }

    return true;
  }

  async function sbExportJSON(userId) {
    var S = await sbLoadUserData(userId);
    return JSON.stringify(S);
  }

  async function sbImportJSON(userId, jsonStr) {
    var S = JSON.parse(jsonStr);
    await sbSaveUserData(userId, S);
    return S;
  }

  // كشف عن وجود بيانات محفوظة في Supabase لهذا المستخدم
  async function sbHasData(userId) {
    if (!USE_SUPABASE) return false;
    var { data, error } = await sb
      .from('quotes')
      .select('id')
      .eq('user_id', userId)
      .limit(1);
    if (error) return false;
    return data && data.length > 0;
  }

  window.SB = {
    init: readConfig,
    isReady: function() { return USE_SUPABASE; },
    client: function() { return sb; },
    onReady: onReady,
    signUp: sbSignUp,
    signIn: sbSignIn,
    signOut: sbSignOut,
    getSession: sbGetSession,
    onAuthStateChange: sbOnAuthStateChange,
    currentUserId: sbCurrentUserId,
    loadUserData: sbLoadUserData,
    saveUserData: sbSaveUserData,
    exportJSON: sbExportJSON,
    importJSON: sbImportJSON,
    hasData: sbHasData
  };

  readConfig();
})();
