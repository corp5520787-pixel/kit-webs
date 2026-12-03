# Los dos caminos para publicar tu sitio

Los dos sirven igual de bien. Lo que cambia es dónde vive el sitio y qué ya tienes.

## Camino hosting: Hostinger (para quien no tiene servidor)

**Qué es:** un plan de hosting web. El sitio vive ahí, con https gratis.
- El plan **Premium** alcanza para un sitio como los del kit: le caben hasta 3 sitios y trae dominio gratis el primer
  año al contratar 12 meses o más (según la página de Hostinger, octubre de 2026).
- **Cómo se conecta el asistente:** con el MCP oficial de Hostinger. La primera vez se abre el navegador para que
  entres con tu cuenta. **No hay llave que copiar ni pegar.**

**Comprarlo (lo haces tú, el asistente nunca compra):**
- Hosting Premium, 12 meses, con descuento de referido Orangutan:
  - en México (en pesos): https://www.hostinger.com/mx/cart?product=hosting%3Ahostinger_premium%3A12&product=hostinger_mail%3Apremium%3A12&period=12&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc7-94f6-723f-98b5-856729d8bd49
  - en otros países (en dólares): https://www.hostinger.com/cart?product=hosting%3Ahostinger_premium%3A12&product=hostinger_mail%3Apremium%3A12&period=12&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc7-94f6-723f-98b5-856729d8bd49
- En el carrito revisa el precio final y lo que incluye antes de pagar. Los precios los pone Hostinger y cambian.

**Lo primero que harás:**
1. Publicar en un subdominio gratis de Hostinger (algo como `tu-negocio-123.hostingersite.com`), ya con https.
2. Cuando esté perfecto, conectar tu dominio (skill dominio).

## Camino EasyPanel: tu VPS (para quien ya tiene servidor)

**Qué es:** si ya tienes un VPS con EasyPanel (por ejemplo, donde vive tu n8n), tu sitio vive ahí mismo.
- **Costo extra: $0.**
- EasyPanel le pone https gratis (Let's Encrypt) a tu dominio.

**Cómo se conecta el asistente:** con una llave de EasyPanel que pegas en una página que se abre en TU computadora.
- La llave nunca pasa por el chat.
- El asistente solo puede tocar el proyecto de tu sitio: tu n8n y lo demás están protegidos por un candado.

**Lo que necesita tu EasyPanel:**
- Versión 2.33 o más nueva (desde ahí tiene API pública). Si es más vieja, se actualiza desde el mismo panel.
- Que el panel abra con **https** (con un dominio). Si lo abres con `http://IP:3000`, primero ponle dominio al panel.

**¿No tienes VPS y lo quieres?** (te sirve para tus sitios Y para n8n), VPS KVM 2 con descuento de referido:
- En México (en pesos):
  - 1 mes: https://www.hostinger.com/mx/cart?product=vps%3Avps_kvm_2&period=1&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc6-fc95-7224-bd64-6540d6ab0fb0
  - 12 meses: https://www.hostinger.com/mx/cart?product=vps%3Avps_kvm_2&period=12&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc7-46f2-73b1-a26e-c020d4a87bb1
  - 24 meses: https://www.hostinger.com/mx/cart?product=vps%3Avps_kvm_2&period=24&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc7-5b2d-7085-b9be-25132954a3d9
- En otros países (en dólares):
  - 1 mes: https://www.hostinger.com/cart?product=vps%3Avps_kvm_2&period=1&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc6-fc95-7224-bd64-6540d6ab0fb0
  - 12 meses: https://www.hostinger.com/cart?product=vps%3Avps_kvm_2&period=12&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc7-46f2-73b1-a26e-c020d4a87bb1
  - 24 meses: https://www.hostinger.com/cart?product=vps%3Avps_kvm_2&period=24&referral_type=cart_link&REFERRALCODE=LCTLEONAR8MO&referral_id=01a11dc7-5b2d-7085-b9be-25132954a3d9

Al comprar el VPS, escoge la plantilla con **EasyPanel** (Hostinger la tiene lista).

## ¿Cuál escojo?

- **Solo quiero mi sitio** → camino hosting.
- **Ya tengo n8n en un VPS** → camino EasyPanel ($0 extra).
- **Quiero sitio y automatizaciones** → un VPS te sirve para las dos cosas.

Puedes construir todo tu sitio en tu computadora antes de decidir: publicar es el último paso.
