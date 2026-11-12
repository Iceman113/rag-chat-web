import { Box, Chip, Stack, Tooltip, Typography, IconButton } from '@mui/material';
import FindInPageOutlinedIcon from '@mui/icons-material/FindInPageOutlined';
import { useTranslation } from 'react-i18next';

/**
 * Concept chips with hover definitions (like rag-admin-panel DocumentDetail).
 * concepts: [{ id, label, definition, sourceTerms[] }]
 * onFocusConcept(concept): chips clickable → focus the graph on the concept.
 * onShowInText(concept): a small "find in text" action → jump to and emphasize it in the Text tab.
 */
export default function ConceptsList({ concepts = [], onFocusConcept, onShowInText }) {
  const { t } = useTranslation();
  if (!concepts.length) {
    return <Typography variant="body2" color="text.secondary">{t('panel.noConcepts')}</Typography>;
  }
  return (
    <Box>
      <Stack direction="row" flexWrap="wrap" gap={0.75}>
        {concepts.map((c) => {
          const tip = c.definition
            ? c.definition
            : c.sourceTerms?.length
              ? c.sourceTerms.join(', ')
              : c.label;
          const clickable = Boolean(onFocusConcept && c.id);
          return (
            <Tooltip key={c.id || c.label} arrow title={tip}>
              <Chip
                size="small"
                variant="outlined"
                label={c.label}
                clickable={clickable}
                onClick={clickable ? () => onFocusConcept(c) : undefined}
                onDelete={onShowInText ? () => onShowInText(c) : undefined}
                deleteIcon={
                  onShowInText
                    ? <FindInPageOutlinedIcon titleAccess={t('panel.showInText')} />
                    : undefined
                }
              />
            </Tooltip>
          );
        })}
      </Stack>
    </Box>
  );
}
