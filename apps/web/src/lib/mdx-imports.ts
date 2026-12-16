const IMPORT_LINE_RE = /^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/;

/**
 * Imports canônicos dos componentes MDX do site: componente, padrão de uso no
 * corpo e a linha `import` a injetar quando o componente é usado.
 */
export const CANONICAL_MDX_IMPORTS: {
  component: string;
  usagePattern: RegExp;
  statement: string;
}[] = [
  {
    component: 'Termo',
    usagePattern: /<Termo\b/,
    statement: "import Termo from '../../../components/Termo.astro';",
  },
  {
    component: 'NotaRef',
    usagePattern: /<NotaRef\b/,
    statement: "import NotaRef from '../../../components/mdx/NotaRef.astro';",
  },
  {
    component: 'NotaItem',
    usagePattern: /<NotaItem\b/,
    statement: "import NotaItem from '../../../components/mdx/NotaItem.astro';",
  },
  {
    component: 'TextoParalelo',
    usagePattern: /<TextoParalelo\b/,
    statement: "import TextoParalelo from '../../../components/mdx/TextoParalelo.astro';",
  },
  {
    component: 'Midia',
    usagePattern: /<Midia\b/,
    statement: "import Midia from '../../../components/mdx/Midia.astro';",
  },
  {
    component: 'EmbedMidia',
    usagePattern: /<EmbedMidia\b/,
    statement: "import EmbedMidia from '../../../components/mdx/EmbedMidia.astro';",
  },
];

/** Resultado da separação de um corpo MDX em imports preservados + corpo editável. */
export interface ExtractedMdxImports {
  preservedImports: string[];
  editableBody: string;
}

/**
 * Separa linhas `import ... from '...'` do corpo editável para que escritores
 * nunca vejam ou excluam imports MDX acidentalmente no editor.
 */
export function extractMdxImports(rawBody: string): ExtractedMdxImports {
  const normalized = rawBody.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const preservedImports: string[] = [];
  const bodyLines: string[] = [];

  for (const line of lines) {
    if (IMPORT_LINE_RE.test(line.trim())) {
      const clean = line.trim().endsWith(';') ? line.trim() : `${line.trim()};`;
      if (!preservedImports.includes(clean)) {
        preservedImports.push(clean);
      }
    } else {
      bodyLines.push(line);
    }
  }

  return {
    preservedImports,
    editableBody: bodyLines.join('\n').replace(/^\n+/, ''),
  };
}

function getImportedIdentifier(statement: string): string | null {
  const match = statement.match(/^import\s+([A-Za-z0-9_$]+)\s+from\s+/);
  return match ? match[1] : null;
}

/**
 * Recombina imports preservados + imports canônicos necessários para os
 * componentes usados no corpo editado, sem duplicação.
 */
export function recombineMdxImports(preservedImports: string[], editableBody: string): string {
  const finalImports: string[] = [];
  const seenIdentifiers = new Set<string>();

  for (const stmt of preservedImports) {
    const clean = stmt.trim().endsWith(';') ? stmt.trim() : `${stmt.trim()};`;
    const id = getImportedIdentifier(clean);
    if (id && seenIdentifiers.has(id)) continue;
    if (id) seenIdentifiers.add(id);
    if (!finalImports.includes(clean)) {
      finalImports.push(clean);
    }
  }

  for (const canonical of CANONICAL_MDX_IMPORTS) {
    if (canonical.usagePattern.test(editableBody) && !seenIdentifiers.has(canonical.component)) {
      finalImports.push(canonical.statement);
      seenIdentifiers.add(canonical.component);
    }
  }

  const trimmedBody = editableBody.replace(/\r\n/g, '\n').trim();
  if (finalImports.length === 0) {
    return trimmedBody;
  }

  return trimmedBody ? `${finalImports.join('\n')}\n\n${trimmedBody}` : finalImports.join('\n');
}
