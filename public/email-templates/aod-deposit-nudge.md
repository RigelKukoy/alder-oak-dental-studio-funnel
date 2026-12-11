# AOD - Deposit Nudge (Marketing -> Emails -> Templates)

```html
﻿<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>Complete your deposit | Alder &amp; Oak Dental Studio</title>
<style>
  :root { color-scheme: light only; supported-color-schemes: light only; }
  @media (prefers-color-scheme: dark) {
    body, .shell { background-color:#eef2ef !important; }
    .card-inner { background-color:#ffffff !important; color:#151a17 !important; }
    .h1 { color:#151a17 !important; }
    .footer-left { background-color:#20513c !important; color:#ffffff !important; }
    .footer-right { background-color:#ffffff !important; }
  }
  [data-ogsc] .card-inner, [data-ogsb] .card-inner { background-color:#ffffff !important; color:#151a17 !important; }
  [data-ogsc] .footer-left, [data-ogsb] .footer-left { background-color:#20513c !important; color:#ffffff !important; }
  [data-ogsc] .footer-right, [data-ogsb] .footer-right { background-color:#ffffff !important; }
  @media only screen and (max-width:620px){
    .shell{padding:12px 10px 24px 10px !important;}
    .main-wrap{width:100% !important;max-width:100% !important;table-layout:fixed !important;border-radius:16px !important;background-image:linear-gradient(to bottom, rgba(238,242,239,0) 42%, #eef2ef 64%), url('https://alder-oak-dental.rigelworks.workers.dev/email-templates/brand/email-hero-v5.webp') !important;background-size:100% 100%, 125% auto !important;background-position:center top, center top !important;}
    .hero{height:176px !important;padding:14px 14px 0 14px !important;}
    .hero-logo{width:84px !important;height:auto !important;}
    .hero-line{padding-top:6px !important;font-size:8.5px !important;letter-spacing:0.12em !important;}
    .card-wrap{padding:0 12px !important;}
    .card{width:100% !important;max-width:100% !important;table-layout:fixed !important;margin-top:0 !important;}
    .card-inner{padding:22px 18px 20px 18px !important;border-radius:16px !important;}
    .h1{font-size:24px !important;line-height:1.22 !important;}
    .footer-table{width:100% !important;max-width:100% !important;table-layout:fixed !important;border-radius:16px !important;}
    .footer-col{display:block !important;width:100% !important;max-width:100% !important;box-sizing:border-box !important;}
    .footer-left{border-radius:16px !important;padding:22px 18px !important;}
    .footer-right{display:none !important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#eef2ef;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef2ef" style="margin:0;padding:0;background-color:#eef2ef;border-collapse:collapse;">
<tr>
<td align="center" valign="top" class="shell" style="padding:32px 16px 40px 16px;background-color:#eef2ef;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="main-wrap" background="https://alder-oak-dental.rigelworks.workers.dev/email-templates/brand/email-hero-v5.webp" style="width:100%;max-width:600px;border-collapse:collapse;background-color:#eef2ef;background-image:url('https://alder-oak-dental.rigelworks.workers.dev/email-templates/brand/email-hero-v5.webp');background-repeat:no-repeat;background-position:center top;background-size:100% auto;border-radius:20px;overflow:hidden;">
    <tr>
      <td class="hero" height="310" align="center" valign="top" style="height:310px;padding:34px 24px 0 24px;text-align:center;">
        <img class="hero-logo" src="https://alder-oak-dental.rigelworks.workers.dev/email-templates/brand/alder-oak-logo-white.png" width="150" height="81" alt="Alder &amp; Oak Dental Studio" style="display:block;margin:0 auto;width:150px;height:81px;border:0;outline:none;text-decoration:none;">
        <div class="hero-line" style="padding-top:12px;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:10.5px;font-weight:500;line-height:1.5;letter-spacing:0.18em;text-transform:uppercase;color:#eef2ef;text-shadow:0 1px 4px rgba(0,0,0,0.55);">Pearl District, Portland</div>
      </td>
    </tr>
    <tr>
      <td class="card-wrap" style="padding:0 22px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="width:100%;max-width:600px;margin:0 auto 0 auto;border-collapse:separate;border-spacing:0;">
          <tr>
            <td class="card-inner" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #d2dbd5;border-radius:20px;padding:34px 32px 30px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:0;">
                <tr>
                  <td bgcolor="#e1e8e3" style="background-color:#e1e8e3;border:1px solid #20513c;border-radius:999px;padding:6px 14px;font-family:ui-monospace,Consolas,monospace;font-size:10.5px;line-height:1.4;letter-spacing:0.1em;color:#16382a;text-transform:uppercase;">DEPOSIT REQUIRED TO CONFIRM</td>
                </tr>
              </table>
              <div class="h1" style="padding-top:18px;font-family:'Erode',Georgia,'Times New Roman',serif;font-size:30px;font-weight:500;line-height:1.18;letter-spacing:-0.3px;color:#151a17;">Hi {{contact.first_name}}, confirm your visit!</div>
              <div style="padding-top:14px;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:15.5px;font-weight:400;line-height:1.7;color:#4c5a52;">Thank you for scheduling with <strong style="color:#151a17;font-weight:600;">Alder &amp; Oak Dental Studio</strong>. To confirm your appointment, please complete your refundable deposit using your secure link below:</div>
              <div style="padding-top:24px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:0;">
                  <tr>
                    <td bgcolor="#a3471f" align="center" style="background-color:#a3471f;border-radius:999px;">
                      <a href="{{contact.pay_link_url}}" style="display:inline-block;padding:15px 30px;border-radius:999px;background-color:#a3471f;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:15px;font-weight:500;line-height:1.2;color:#ffffff;text-decoration:none;">Complete Your Deposit</a>
                    </td>
                  </tr>
                </table>
              </div>
              <div style="padding-top:20px;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:12px;line-height:1.5;color:#4c5a52;">Direct link:</div>
              <div style="padding-top:3px;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.6;color:#20513c;word-break:break-all;overflow-wrap:break-word;">{{contact.pay_link_url}}</div>
              <div style="padding-top:6px;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.5;color:#4c5a52;">Link expires: {{contact.pay_link_expires_at}}</div>
              <div style="padding-top:30px;font-family:ui-monospace,Consolas,monospace;font-size:10.5px;line-height:1.4;letter-spacing:0.14em;color:#4c5a52;text-transform:uppercase;">What to expect</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin-top:10px;">
                  <tr>
                    <td width="34" valign="top" style="width:34px;padding:13px 0;border-bottom:1px solid #d2dbd5;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.6;color:#20513c;">01</td>
                    <td valign="top" style="padding:13px 0;border-bottom:1px solid #d2dbd5;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.6;color:#151a17;">Your deposit is applied directly toward your visit and is refundable with 24 hours' notice.</td>
                  </tr>
                  <tr>
                    <td width="34" valign="top" style="width:34px;padding:13px 0;border-bottom:1px solid #d2dbd5;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.6;color:#20513c;">02</td>
                    <td valign="top" style="padding:13px 0;border-bottom:1px solid #d2dbd5;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.6;color:#151a17;">Once completed, your appointment moves immediately to Confirmed in our studio schedule.</td>
                  </tr>
                  <tr>
                    <td width="34" valign="top" style="width:34px;padding:13px 0;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.6;color:#20513c;">03</td>
                    <td valign="top" style="padding:13px 0;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.6;color:#151a17;">Questions? Simply reply to this email or call us at <a href="tel:+15035550194" style="color:#20513c;text-decoration:underline;white-space:nowrap;">(503) 555-0194</a>.</td>
                  </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td height="28" style="height:28px;font-size:0;line-height:0;">&nbsp;</td>
    </tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;">
    <tr>
      <td height="16" style="height:16px;font-size:0;line-height:0;">&nbsp;</td>
    </tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="footer-table" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;border:1px solid #d2dbd5;border-radius:20px;overflow:hidden;">
    <tr>
      <td class="footer-col footer-left" width="390" valign="middle" bgcolor="#20513c" style="width:390px;background-color:#20513c;padding:28px 30px;border-radius:20px 0 0 20px;">
        <div style="font-family:'Erode',Georgia,'Times New Roman',serif;font-size:21px;font-weight:600;letter-spacing:-0.015em;line-height:1.25;color:#ffffff;">Alder &amp; Oak Dental Studio</div>
        <div style="padding-top:8px;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:13.5px;font-weight:600;line-height:1.5;color:#a9cbb4;">Call <a href="tel:+15035550194" style="color:#ffffff;text-decoration:underline;white-space:nowrap;">(503) 555 0194</a></div>
        <div style="padding-top:6px;font-family:'Satoshi',system-ui,'Segoe UI',Arial,sans-serif;font-size:12px;font-weight:400;line-height:1.65;color:rgba(238,242,239,0.82);">Mon to Fri, 8 AM to 5:30 PM &nbsp;|&nbsp; Sat, 9 AM to 1 PM<br/><a href="https://maps.google.com/?q=1214+NW+Flanders+St,+Portland,+OR+97209" style="color:#a9cbb4;text-decoration:none;">1214 NW Flanders St, Portland, OR 97209</a></div>
      </td>
      <td class="footer-col footer-right" width="210" valign="middle" align="center" bgcolor="#ffffff" style="width:210px;background-color:#ffffff;padding:28px;border-radius:0 20px 20px 0;text-align:center;">
        <img src="https://alder-oak-dental.rigelworks.workers.dev/email-templates/brand/alder-oak-mark-brand.png" width="84" height="80" alt="Alder &amp; Oak" style="display:block;margin:0 auto;width:84px;height:80px;border:0;">
      </td>
    </tr>
  </table>
</td>
</tr>
</table>
</body>
</html>
```
