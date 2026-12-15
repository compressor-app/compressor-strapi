import { Box, Flex, Typography } from '@strapi/design-system';
import { Information, WarningCircle } from '@strapi/icons';

type Props = { text: string; title: string; variant: 'danger' | 'primary' };

export const Notice = ({ text, title, variant }: Props) => {
  const Icon = variant === 'danger' ? WarningCircle : Information;

  return (
    <Box
      background={`${variant}100`}
      borderColor={`${variant}200`}
      hasRadius
      padding={4}
      role={variant === 'danger' ? 'alert' : 'note'}
    >
      <Flex alignItems="flex-start" gap={3}>
        <Box paddingTop={1}>
          <Icon fill={`${variant}600`} />
        </Box>
        <Box>
          <Typography fontWeight="bold" tag="p">
            {title}
          </Typography>
          <Typography tag="p">{text}</Typography>
        </Box>
      </Flex>
    </Box>
  );
};
