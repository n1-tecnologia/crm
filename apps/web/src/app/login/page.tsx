/**
 * `/login` — o endereço da entrada do protótipo, que dizia "qualquer usuário e
 * senha entram" e só navegava ao Início sem autenticar (segunda passada · G5,
 * U-013). A tela saiu: a entrada de verdade é `/entrar`.
 *
 * Quem decide o destino é o `proxy.ts`, antes de a página rodar: com sessão, o
 * Início; sem ela, `/entrar` sem `para` (`destinoSemSessao`). Este redirect é a
 * reserva, para o endereço nunca desenhar nada nem cair no 404.
 */

import { redirect } from "next/navigation";

export default function EnderecoAntigoDeEntrada(): never {
  redirect("/entrar");
}
