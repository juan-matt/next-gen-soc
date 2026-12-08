import { ApiError, bodyString } from '@/utils/api-handler';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { forgetSecops } from '@/utils/secops-mcp';
import 'server-only';

// CRUD for Google SecOps MCP connections (Admin > AI Provider > MCP
// Connectors). The service account key is stored encrypted and never
// returned; only its client_email is shown.

const REGION = /^[a-z0-9-]{2,40}$/;

const parseServiceAccount = (raw: string): { json: string; email: string } => {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'The service account must be the JSON key file from Google Cloud.');
  }
  if (
    value?.type !== 'service_account' ||
    typeof value.client_email !== 'string' ||
    typeof value.private_key !== 'string' ||
    !value.private_key.includes('PRIVATE KEY')
  ) {
    throw new ApiError(
      400,
      'This is not a service account key (needs type "service_account", client_email and private_key).'
    );
  }
  return { json: JSON.stringify(value), email: value.client_email };
};

const parseBody = (body: Record<string, unknown>, isCreate: boolean) => {
  const projectId = bodyString(body, 'projectId', 100);
  const instanceId = bodyString(body, 'instanceId', 100);
  const region = bodyString(body, 'region', 40).toLowerCase();
  const serviceAccount = bodyString(body, 'serviceAccount', 20_000);
  if (!/^[a-z0-9][a-z0-9-]{1,98}$/i.test(projectId)) {
    throw new ApiError(400, 'Enter the Google Cloud project ID or number.');
  }
  if (!/^[a-z0-9-]{4,100}$/i.test(instanceId)) {
    throw new ApiError(400, 'Enter the SecOps customer ID (instance ID, a UUID).');
  }
  if (!REGION.test(region)) throw new ApiError(400, 'Enter the SecOps region, e.g. us or europe.');
  if (isCreate && !serviceAccount) throw new ApiError(400, 'Paste the service account JSON key.');
  return {
    projectId,
    instanceId,
    region,
    isActive: body.isActive !== false,
    account: serviceAccount ? parseServiceAccount(serviceAccount) : null
  };
};

export const listConnections = async () => {
  const [rows, customers] = await Promise.all([
    prisma.secopsMcpConnections.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.customers.findMany({ select: { id: true, code: true, name: true, deletedAt: true } })
  ]);
  return rows
    .map(({ serviceAccount: _secret, tools, ...row }) => {
      const customer = customers.find((c) => c.id === row.customerId);
      let toolList: string[] = [];
      try {
        toolList = tools ? JSON.parse(tools) : [];
      } catch {}
      return {
        ...row,
        customerName: customer?.name ?? '(deleted customer)',
        customerCode: customer?.code ?? '',
        customerArchived: !customer || !!customer.deletedAt,
        tools: toolList
      };
    })
    .sort((a, b) => a.customerName.localeCompare(b.customerName));
};

// Customers for the picker, with their Chronicle settings to prefill
// project / customer ID / region (never the service account).
export const listConnectionCustomers = async () => {
  const [customers, used] = await Promise.all([
    prisma.customers.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        chronicle: {
          select: { gCustomerId: true, gcpProjectNumber: true, region: true, deletedAt: true }
        }
      },
      where: { deletedAt: null },
      orderBy: { name: 'asc' }
    }),
    prisma.secopsMcpConnections.findMany({ select: { customerId: true } })
  ]);
  return customers.map((customer) => {
    const chronicle = customer.chronicle && !customer.chronicle.deletedAt ? customer.chronicle : null;
    return {
      id: customer.id,
      code: customer.code,
      name: customer.name,
      hasConnection: used.some((row) => row.customerId === customer.id),
      suggested: chronicle
        ? {
            projectId: chronicle.gcpProjectNumber,
            instanceId: chronicle.gCustomerId,
            region: chronicle.region.toLowerCase()
          }
        : null
    };
  });
};

export const createConnection = async (body: Record<string, unknown>, userId: string) => {
  const customerId = bodyString(body, 'customerId', 25);
  const customer = await prisma.customers.findFirst({
    select: { id: true, name: true },
    where: { id: customerId, deletedAt: null }
  });
  if (!customer) throw new ApiError(400, 'Choose a customer.');
  if (await prisma.secopsMcpConnections.findUnique({ where: { customerId } })) {
    throw new ApiError(409, `${customer.name} already has a SecOps MCP connection. Edit it instead.`);
  }
  const input = parseBody(body, true);
  const row = await prisma.secopsMcpConnections.create({
    data: {
      customerId,
      projectId: input.projectId,
      instanceId: input.instanceId,
      region: input.region,
      isActive: input.isActive,
      serviceAccount: encrypt(input.account!.json),
      accountEmail: input.account!.email,
      createdById: userId,
      lastUpdatedById: userId
    }
  });
  forgetSecops(customerId);
  return row.id;
};

export const updateConnection = async (
  id: string,
  body: Record<string, unknown>,
  userId: string
): Promise<void> => {
  const row = await prisma.secopsMcpConnections.findUnique({ where: { id } });
  if (!row) throw new ApiError(404, 'Connection not found.');
  const input = parseBody(body, false);
  const changed =
    !!input.account ||
    input.projectId !== row.projectId ||
    input.instanceId !== row.instanceId ||
    input.region !== row.region;
  await prisma.secopsMcpConnections.update({
    where: { id },
    data: {
      projectId: input.projectId,
      instanceId: input.instanceId,
      region: input.region,
      isActive: input.isActive,
      lastUpdatedById: userId,
      ...(input.account && {
        serviceAccount: encrypt(input.account.json),
        accountEmail: input.account.email
      }),
      // A changed target invalidates the last test.
      ...(changed && {
        lastTestedAt: null,
        lastTestSuccess: null,
        lastTestMessage: null,
        endpoint: null,
        toolCount: null,
        tools: null
      })
    }
  });
  forgetSecops(row.customerId);
};

export const deleteConnection = async (id: string): Promise<void> => {
  const row = await prisma.secopsMcpConnections.findUnique({ where: { id } });
  if (!row) throw new ApiError(404, 'Connection not found.');
  await prisma.secopsMcpConnections.delete({ where: { id } });
  forgetSecops(row.customerId);
};

export const customerIdOfConnection = async (id: string): Promise<string> => {
  const row = await prisma.secopsMcpConnections.findUnique({
    select: { customerId: true },
    where: { id }
  });
  if (!row) throw new ApiError(404, 'Connection not found.');
  return row.customerId;
};
