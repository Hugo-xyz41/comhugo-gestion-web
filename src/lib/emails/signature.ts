/**
 * Signature HTML de Hugo, ajoutée sous chaque e-mail écrit en texte (pas sous les modèles HTML, qui ont la leur).
 * Modifiable dans E-mails › Signature ; cette version sert tant qu'il ne l'a pas changée (et pour « Rétablir »).
 *
 * Optimisations par rapport à l'original : fragment sans <html>/<head>/<body> (une signature s'insère dans un message),
 * largeur souple (560 px au maximum, se resserre sur téléphone ; bloc fixe de 560 px pour Outlook), tableaux marqués
 * « présentation » (lecteurs d'écran), caractères spéciaux en entités, lien du site corrigé (« [www…](…) » → « www… »).
 */
export const SIGNATURE_DEFAUT = `<!--[if mso]><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="560"><tr><td><![endif]-->
<div style="max-width:560px; margin:0; padding:0;">

<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse; width:100%; background-color:#ffffff;">
  <tr>
    <td width="106" valign="middle" style="width:106px; padding:16px 0;">
      <a href="https://www.comhugo.xyz/" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/Logo-comhugo-glitch-2-resize.gif" alt="Com&#39;Hugo" width="96" height="96" style="display:block; width:96px; height:96px; border:0; outline:none;"></a>
    </td>
    <td width="1" style="width:1px; background-color:#dddddd; font-size:1px; line-height:1px;">&nbsp;</td>
    <td valign="middle" style="padding:16px 0 16px 20px;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td style="font-family:Calibri,Helvetica,Arial,sans-serif; font-size:19px; line-height:24px; font-weight:700; color:#111111; padding-bottom:2px;">Hugo Leroy / Com&#39;Hugo</td>
        </tr>
        <tr>
          <td style="font-family:Calibri,Helvetica,Arial,sans-serif; font-size:11px; line-height:15px; font-weight:700; color:#E52A3A; letter-spacing:1.2px; text-transform:uppercase; padding-bottom:7px;">Graphisme &nbsp;&mdash;&nbsp; Webdesign Freelance</td>
        </tr>
        <tr>
          <td style="font-family:Calibri,Helvetica,Arial,sans-serif; font-size:10px; line-height:14px; color:#999999; letter-spacing:0.3px; padding-bottom:9px;">Logo &middot; Affiches &middot; Site web &middot; R&eacute;f&eacute;rencement &middot; Strat&eacute;gie de communication &amp; marketing &middot; &Eacute;v&eacute;nementiel</td>
        </tr>
        <tr>
          <td style="font-family:Calibri,Helvetica,Arial,sans-serif; font-size:13px; line-height:18px; color:#444444; padding-bottom:2px;"><a href="tel:+33665493688" style="color:#444444; text-decoration:none; white-space:nowrap;">+33 (0)6 65 49 36 88</a> &nbsp;&middot;&nbsp; <a href="mailto:pro.hugoleroy@gmail.com" style="color:#444444; text-decoration:none;">pro.hugoleroy@gmail.com</a></td>
        </tr>
        <tr>
          <td style="font-family:Calibri,Helvetica,Arial,sans-serif; font-size:13px; line-height:18px; padding-top:1px;"><a href="https://www.comhugo.xyz/" target="_blank" style="color:#111111; text-decoration:none; font-weight:700;">www.comhugo.xyz</a></td>
        </tr>
      </table>
    </td>
  </tr>
</table>

<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse; width:100%; background-color:#ffffff;">
  <tr>
    <td height="1" style="background-color:#eeeeee; font-size:1px; line-height:1px;">&nbsp;</td>
  </tr>
  <tr>
    <td align="right" style="padding:7px 0;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td style="padding-right:6px;"><a href="https://www.facebook.com/comhugodesign" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/icon_rs/icon_facebook.jpg" alt="Facebook" width="20" height="20" style="display:block; border:0; outline:none;"></a></td>
          <td style="padding-right:6px;"><a href="https://www.instagram.com/comhugo_design/" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/icon_rs/icon_instagram.jpg" alt="Instagram" width="20" height="20" style="display:block; border:0; outline:none;"></a></td>
          <td style="padding-right:6px;"><a href="https://www.linkedin.com/in/hugo-leroy-158a42a9/" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/icon_rs/icon_linkedin.jpg" alt="LinkedIn" width="20" height="20" style="display:block; border:0; outline:none;"></a></td>
          <td style="padding-right:12px;"><a href="https://g.page/r/CWW4HUKk7dEhEBM/review" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/icon_rs/icon_google.jpg" alt="Google" width="20" height="20" style="display:block; border:0; outline:none;"></a></td>
          <td style="font-family:Calibri,Helvetica,Arial,sans-serif; font-size:11px; line-height:15px;"><a href="https://g.page/r/CWW4HUKk7dEhEBM/review" target="_blank" style="color:#127BB7; text-decoration:none;">D&eacute;poser un avis Google</a></td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td height="1" style="background-color:#e0e0e0; font-size:1px; line-height:1px;">&nbsp;</td>
  </tr>
</table>

<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse; width:100%; background-color:#ffffff;">
  <tr>
    <td width="33%" valign="top" style="padding:10px 10px 10px 0;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td width="40" valign="top" style="width:40px;"><a href="https://meusnesinjazz.fr/" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/logo-mij.jpg" alt="Meusnes in Jazz" width="40" height="40" style="display:block; border:0; outline:none;"></a></td>
          <td valign="top" style="padding-left:7px; font-family:Calibri,Helvetica,Arial,sans-serif; font-size:10px; color:#777777; line-height:1.5;"><span style="color:#222222; font-weight:700; font-size:11px;">Festival Meusnes in Jazz</span><br>Organisation &middot; Communication &middot; Booking</td>
        </tr>
      </table>
    </td>
    <td width="33%" valign="top" style="padding:10px;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td width="40" valign="top" style="width:40px;"><a href="https://www.h-run.fr/" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/logo-hrun.jpg" alt="HRun Festival" width="40" height="40" style="display:block; border:0; outline:none;"></a></td>
          <td valign="top" style="padding-left:7px; font-family:Calibri,Helvetica,Arial,sans-serif; font-size:10px; color:#777777; line-height:1.5;"><span style="color:#222222; font-weight:700; font-size:11px;">Festival HRun</span><br>Organisation &middot; Communication</td>
        </tr>
      </table>
    </td>
    <td width="33%" valign="top" style="padding:10px 0 10px 10px;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td width="40" valign="top" style="width:40px;"><a href="https://antirouille.biz/" target="_blank" style="text-decoration:none;"><img src="https://www.comhugo.xyz/DOCS/MAIL/logo-antirouille.jpg" alt="@ntirouille" width="40" height="40" style="display:block; border:0; outline:none;"></a></td>
          <td valign="top" style="padding-left:7px; font-family:Calibri,Helvetica,Arial,sans-serif; font-size:10px; color:#777777; line-height:1.5;"><span style="color:#222222; font-weight:700; font-size:11px;">@ntirouille Communication</span><br>Webdesigner</td>
        </tr>
      </table>
    </td>
  </tr>
</table>

</div>
<!--[if mso]></td></tr></table><![endif]-->`;
