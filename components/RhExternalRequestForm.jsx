"use client";
import { ExternalLink, ClipboardList, Info, ShieldCheck } from "lucide-react";

const FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSeS7h0SQQ29pduG5UwqK10_Hf9eWGqmJynPCpjbMIyaUtRftw/viewform";

export default function RhExternalRequestForm() {
  return (
    <section className="rh-external-request">
      <header className="rh-external-request-heading">
        <div className="rh-external-request-icon">
          <ClipboardList size={24} />
        </div>
        <div>
          <span className="eyebrow">26FIT • GESTÃO DE RH</span>
          <h2>Solicitação ao RH</h2>
          <p>Preencha o formulário oficial sem sair do painel da liderança.</p>
        </div>
        <a className="btn secondary" href={FORM_URL} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} /> Abrir formulário
        </a>
      </header>
      <div className="rh-external-request-notice">
        <Info size={18} />
        <p>
          Este formulário ainda é gerenciado pelo Google Forms. Os dados enviados são recebidos no
          destino definido pelo proprietário do formulário e{" "}
          <strong>não aparecem automaticamente na lista de solicitações do Portal RH</strong>. Para
          centralizar as respostas com a Verônica, será necessária a migração dos campos para o
          portal.
        </p>
      </div>
      <div className="rh-external-request-frame">
        <iframe
          title="Formulário oficial de solicitação ao RH"
          src={FORM_URL + "?embedded=true"}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <p className="rh-external-request-foot">
        <ShieldCheck size={15} /> Utilize somente os canais autorizados pelo Departamento Pessoal.
        Caso o formulário não seja exibido, clique em “Abrir formulário”.
      </p>
    </section>
  );
}
