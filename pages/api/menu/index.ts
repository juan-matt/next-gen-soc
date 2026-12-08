import { ETemplateError } from '@/enums/template-error-enum';
import { IMenu, ISession } from '@/interfaces/core';
import { IMenuAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IMenuAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const session: ISession = getSession(req);

    if (req.method === 'GET') {
      const { fetchAll } = req.query;

      const [userPermissions, menus] = await Promise.all([
        prisma.userPermissions.findMany({
          select: {
            permission: {
              select: {
                name: true,
                menu: {
                  select: {
                    id: true
                  }
                }
              }
            }
          },
          where: { userId: session.id, deletedAt: null }
        }),
        prisma.menus.findMany({
          select: {
            id: true,
            name: true,
            path: true,
            subMenu: {
              select: {
                id: true,
                name: true,
                path: true
              },
              where: { deletedAt: null },
              orderBy: { sortOrder: 'asc' }
            },
            ...(fetchAll && {
              parentMenu: {
                select: {
                  id: true,
                  name: true,
                  path: true
                }
              },
              sortOrder: true,
              createdAt: true,
              updatedAt: true,
              deletedAt: true
            })
          },
          where: {
            parentMenuId: null,
            ...(!fetchAll && { deletedAt: null })
          },
          orderBy: { sortOrder: 'asc' }
        })
      ]);

      const allowedMenuIds = new Set(
        userPermissions
          .filter(
            (userPermission): boolean =>
              userPermission.permission?.name?.endsWith('.view') ||
              userPermission.permission?.name?.endsWith('.manage')
          )
          .map(
            (userPermission): string | undefined =>
              userPermission.permission?.menu?.id
          )
      );
      const filteredMenus: IMenu[] = fetchAll
        ? menus
        : menus
            .map((menu: IMenu): IMenu | null => {
              if (!menu.path) {
                const filteredSubMenu: IMenu[] = menu.subMenu!.filter(
                  (subMenu: IMenu): boolean =>
                    allowedMenuIds.has(subMenu.id!) ||
                    subMenu.name === 'AbuseIPDB'
                );
                return filteredSubMenu.length > 0
                  ? { ...menu, subMenu: filteredSubMenu }
                  : null;
              }
              return allowedMenuIds.has(menu.id!) ||
                menu.name === 'Home' ||
                menu.name === 'Guidance'
                ? menu
                : null;
            })
            .filter((menu): menu is IMenu => menu !== null);

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${filteredMenus.length} menu(s).`,
        data: filteredMenus
      });
    }
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
