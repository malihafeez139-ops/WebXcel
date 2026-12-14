<?php
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/head.php';
if (uid()) { header('Location: dashboard.php'); exit; }
page_head('WebXcel – Sign in');
?>
<body>
<div class="auth">
  <section class="auth-hero">
    <div class="logo"><span class="logo-mark" id="lg"></span> WebXcel</div>
    <h1>Spreadsheets, rebuilt for the browser.</h1>
    <p>A full spreadsheet with 200+ formulas, live charts, pivot tables, real-time sharing and a built-in web scraper.</p>
    <ul>
      <li><span id="i1"></span> Formulas, charts, pivots &amp; conditional formatting</li>
      <li><span id="i2"></span> Scrape any public web table straight into a sheet</li>
      <li><span id="i3"></span> Share with roles, version history, auto-save</li>
    </ul>
  </section>
  <section class="auth-pane">
    <form class="auth-card" id="f" novalidate autocomplete="on">
      <h2 id="ttl">Welcome back</h2>
      <p class="sub" id="sub">Sign in to open your spreadsheets.</p>
      <div class="auth-err" id="err" role="alert"></div>
      <label class="fld" id="nameW" style="display:none"><span>Full name</span><input class="inp" id="name" autocomplete="name" maxlength="80"></label>
      <label class="fld"><span>E-mail</span><input class="inp" id="email" type="email" autocomplete="email" required></label>
      <label class="fld"><span>Password</span><input class="inp" id="pw" type="password" autocomplete="current-password" required>
        <div class="pw-meter" id="meter" style="display:none"><i></i></div></label>
      <button class="btn primary" id="go" style="width:100%;height:44px;margin-top:6px" type="submit">Sign in</button>
      <div class="or">or</div>
      <button class="btn" id="guest" type="button" style="width:100%;height:42px">Continue as guest</button>
      <p class="sub" style="text-align:center;margin:18px 0 0"><span id="alt">New here?</span> <button class="link" id="sw" type="button">Create an account</button></p>
    </form>
  </section>
</div>
<script src="assets/js/icons.js"></script><script src="assets/js/ui.js"></script>
<script>
(function(){
  var WX=window.WX,$=function(i){return document.getElementById(i)};
  WX.csrf=<?= json_for_html(csrf()) ?>;
  $('lg').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="#217346" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  $('i1').innerHTML=WX.icon('chart',14);$('i2').innerHTML=WX.icon('globe',14);$('i3').innerHTML=WX.icon('share',14);
  var reg=false;
  function mode(r){reg=r;$('nameW').style.display=r?'':'none';$('meter').style.display=r?'':'none';$('ttl').textContent=r?'Create your account':'Welcome back';$('sub').textContent=r?'Free, takes ten seconds.':'Sign in to open your spreadsheets.';$('go').textContent=r?'Create account':'Sign in';$('alt').textContent=r?'Already registered?':'New here?';$('sw').textContent=r?'Sign in':'Create an account';$('pw').autocomplete=r?'new-password':'current-password';$('err').style.display='none';}
  $('sw').onclick=function(){mode(!reg)};
  $('pw').oninput=function(){var v=this.value,s=0;if(v.length>=8)s++;if(v.length>=12)s++;if(/[A-Z]/.test(v)&&/[a-z]/.test(v))s++;if(/\d/.test(v))s++;if(/[^\w]/.test(v))s++;var m=$('meter').firstChild;m.style.width=s*20+'%';m.style.background=['#e5484d','#e5484d','#f5a524','#f5a524','#46a758','#217346'][s];};
  function fail(m){var e=$('err');e.textContent=m;e.style.display='block';}
  async function call(a,d){try{var r=await WX.api('api/auth.php?action='+a,d);location.href='dashboard.php';}catch(e){fail(e.message);$('go').disabled=false;}}
  $('f').onsubmit=function(ev){ev.preventDefault();$('err').style.display='none';
    if(!$('email').value.trim()||!$('pw').value)return fail('Enter your e-mail and password');
    if(reg&&!$('name').value.trim())return fail('Please enter your name');
    if(reg&&$('pw').value.length<8)return fail('Password must be at least 8 characters');
    $('go').disabled=true;call(reg?'register':'login',{name:$('name').value,email:$('email').value,password:$('pw').value});};
  $('guest').onclick=function(){call('guest',{})};
})();
</script>
</body></html>
