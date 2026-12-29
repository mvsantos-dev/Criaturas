import { CHEMS, GERMS, GERM_COUNT, remedyInfo } from '@core';
import type { BloodView } from '@simulation';

/**
 * POR DENTRO.
 *
 * O que o jogo de 1996 mostrava num kit de laboratório: as substâncias, subindo e
 * descendo enquanto se olha. A doença e a defesa andam na mesma linha, uma de cada
 * lado, porque é uma corrida — e dá para ver quem está ganhando.
 */
export function Inside({ blood, she }: { blood: BloodView; she: string }) {
  const rows = CHEMS.map((one, i) => ({ ...one, i, level: blood.level[i] ?? 0 }));
  const hormones = rows.filter((one) => one.group === 'hormone');
  const toxins = rows.filter((one) => one.group === 'toxin' && one.level > 0.03);
  const remedies = rows.filter((one) => one.group === 'remedy' && one.level > 0.03);
  const met = Array.from({ length: GERM_COUNT }, (_, g) => g).filter(
    (g) => blood.germ[g]! > 0 || blood.shield[g]! > 0.05,
  );
  return (
    <>
      {blood.ill ? (
        <p className="caged caged--ill">
          <b>
            {she} está {blood.ill.state}
          </b>
          {`${remedyInfo(blood.ill.remedy).name} ajuda, e cresce ${remedyInfo(blood.ill.remedy).grows}`}
        </p>
      ) : (
        <p className="note">
          <b>Está sã.</b>
        </p>
      )}
      <h4>hormônios</h4>
      {hormones.map((one) => (
        <Flask key={one.i} name={one.name} does={one.does} level={one.level} tone="hormone" />
      ))}
      {toxins.length > 0 && <h4>veneno no sangue</h4>}
      {toxins.map((one) => (
        <Flask key={one.i} name={one.name} does={one.does} level={one.level} tone="toxin" />
      ))}
      {remedies.length > 0 && <h4>remédio fazendo efeito</h4>}
      {remedies.map((one) => (
        <Flask key={one.i} name={one.name} does={one.does} level={one.level} tone="remedy" />
      ))}
      <h4>doença e defesa</h4>
      {met.length === 0 ? (
        <p className="note">nunca pegou nada: o corpo ainda não aprendeu a se defender</p>
      ) : (
        met.map((g) => (
          <div key={g} className="duel">
            <span>{GERMS[g]!.name}</span>
            <i className="duel__germ">
              <b style={{ width: `${Math.round(blood.germ[g]! * 100)}%` }} />
            </i>
            <i className="duel__shield">
              <b style={{ width: `${Math.round(blood.shield[g]! * 100)}%` }} />
            </i>
          </div>
        ))
      )}
      {met.length > 0 && <p className="duel__key">à esquerda a doença, à direita a defesa</p>}
      <p className="note">{inborn(blood)}</p>
    </>
  );
}

function Flask(props: { name: string; does: string; level: number; tone: string }) {
  return (
    <div className="flask" title={`${props.name}: ${Math.round(props.level * 100)}%`}>
      <span>
        {props.name}
        <small>{props.does}</small>
      </span>
      <i className={`flask__tube flask__tube--${props.tone}`}>
        <b style={{ width: `${Math.round(props.level * 100)}%` }} />
      </i>
    </div>
  );
}

function inborn({ immunity, stomach }: BloodView): string {
  const defence =
    immunity > 0.66
      ? 'Nasceu com defesa forte'
      : immunity < 0.34
        ? 'Nasceu com defesa fraca'
        : 'A defesa de nascença é comum';
  const belly =
    stomach > 0.66
      ? 'e o estômago aguenta quase tudo'
      : stomach < 0.34
        ? 'e o estômago é delicado'
        : 'e o estômago também';
  return `${defence}, ${belly}. Isso passa para os filhotes.`;
}
