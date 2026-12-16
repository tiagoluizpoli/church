export const TEMPLATE_LIST_QUERY_KEY = ['planning-templates'] as const;

interface TemplateQueryKeyInput {
  templateId: string;
}

export function templateDetailQueryKey({ templateId }: TemplateQueryKeyInput) {
  return ['planning-template', templateId] as const;
}

export function templateUsageQueryKey({ templateId }: TemplateQueryKeyInput) {
  return ['planning-template-usage', templateId] as const;
}

export function templatePrecedencesQueryKey({
  templateId,
}: TemplateQueryKeyInput) {
  return ['planning-template-precedences', templateId] as const;
}
