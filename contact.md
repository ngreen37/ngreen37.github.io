---
layout: default
title: Contact
permalink: /contact/
body_class: theme-bw
---

{% comment %} MERGED 2026-07-15 (Nate: "The About and Contact are redundant… combine the two.
     Then remove About."). /about/ is gone; its redirects live in _data/brands.yml and the
     command palette.

     ⛑⛑ STRIPPED TO TWO ELEMENTS 2026-09-07, his call: *"make it way more formal… Basically
     all that's left is the Get in Touch and the brief Zoho line."* Out went the old
     address and both Copy buttons, the "Opening the line…" type-out, the Princess photo and
     caption, "One person behind the curtain", and the chess-lessons line.
     ⚠ THE PRINCESS PHOTO IS COMING BACK SOMEWHERE ELSE — *"That's a PJCC thing; we'll add it
     later."* assets/images/Princess-3.jpg is still on disk and is not to be deleted.
     [[removed-not-forgotten]]
     ⚠ THE SIDEBARS ARE HIS: *"We'll use the sidebars to add animations I make to that page."*
     The column is deliberately narrow and centered so there is room either side; don't fill
     it with anything of mine. {% endcomment %}

<div class="hello-page">

  <section class="hello-hero">
    <h1 class="hello-headline" data-jp="お問い合わせ">Get in touch.</h1>
    <div class="hello-rule" aria-hidden="true"></div>
    <p class="hello-line">Correspondence is by email.</p>
    <a class="hello-mail" href="mailto:McPuppy@chesswild.com">McPuppy@chesswild.com</a>
  </section>

</div>

<style>
/* ── Contact — McPuppy monochrome, formal register ──────────────────────────────────
   ⚠ THE TYPE-OUT AND THE GLOW CAME OUT WITH THE COPY, not as a separate tidy-up: a blinking
   terminal cursor and a pulsing address are the opposite of "way more formal", and both were
   the only users of their keyframes. The rise-in stays — it is the site's ordinary entrance. */
.hello-page { max-width: 720px; margin: 0 auto; padding: 8px 0 56px;
  --ink:#1e232c; --mut:#333944; }

.hello-hero { position:relative; text-align:center; padding:76px 30px 72px; border-radius:22px;
  overflow:hidden;
  background:
    radial-gradient(120% 90% at 50% -10%, rgba(255,255,255,0.55), transparent 60%),
    #f3ecdc;
  border:1px solid rgba(0,0,0,0.10);
  box-shadow:0 24px 60px -28px rgba(0,0,0,0.75);
  animation: hello-rise .9s cubic-bezier(.22,1,.36,1) both; }
/* ⚠ A STATIC HAIRLINE, NOT THE OLD SWEEP. The silver band used to slide across the top of the
   hero on a 7s loop; a moving light on a contact page is a flourish, and this page is not
   flourishing any more. */
.hello-hero::before { content:""; position:absolute; inset:0 0 auto 0; height:3px;
  background:linear-gradient(90deg, rgba(122,79,36,0), #7a4f24 50%, rgba(122,79,36,0)); }

/* ⚠ `.hello-hero` in front: `body.theme-bw h1` (0,1,2) outranks a lone class; the color is the fallback where text can't take the gradient */
.hello-hero .hello-headline { color:#1e232c; font-family:'Poppins','Poppins Fallback',sans-serif; font-weight:700; letter-spacing:-0.5px;
  line-height:1.08; font-size:clamp(34px,4.6vw,52px); margin:0;
  background:linear-gradient(100deg, #1e232c 0%, #333944 60%, #565d69 100%);
  -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; }

.hello-rule { width:64px; height:1px; margin:26px auto; background:rgba(30,35,44,0.25); }

.hello-line { margin:0 auto; max-width:46ch; font-size:clamp(15px,1.9vw,17px); line-height:1.75;
  color:var(--mut); }

/* ⚠ `.hello-hero` in front: `body.theme-bw a` (0,1,2) paints a link #aaa, 1.9:1 on this paper */
.hello-hero .hello-mail { display:inline-flex; align-items:center; min-height:44px; margin-top:10px; padding:0 6px;
  font-family:'Poppins','Poppins Fallback',sans-serif; font-weight:600; font-size:clamp(17px,2.2vw,20px);
  color:var(--ink); text-decoration:underline; text-decoration-thickness:1px; text-underline-offset:5px; }
.hello-hero .hello-mail:hover, .hello-hero .hello-mail:focus-visible { color:#7a4f24; }

@keyframes hello-rise { from{opacity:0; transform:translateY(26px) scale(.98);} to{opacity:1; transform:none;} }

@media (max-width:700px){ .hello-hero { padding:56px 20px 52px; } }
@media (prefers-reduced-motion: reduce){ .hello-hero { animation:none; } }
</style>
