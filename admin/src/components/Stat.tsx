import { Box, Flex, Typography } from '@strapi/design-system';

export const Stat = ({ label, note, value }: { label: string; note?: string; value: string }) => (
  <Box background="neutral0" hasRadius padding={5} shadow="tableShadow" height="100%">
    <Flex alignItems="flex-start" direction="column" gap={1}>
      <Typography textColor="neutral600" variant="pi">
        {label}
      </Typography>
      <Typography ellipsis fontWeight="bold" maxWidth="100%" variant="beta">
        {value}
      </Typography>
      <Typography textColor="neutral600" variant="pi">
        {note || ' '}
      </Typography>
    </Flex>
  </Box>
);
