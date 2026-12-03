const ENDPOINT = "https://backboard.railway.com/graphql/v2";

class RailwayAPI {
  constructor(token) {
    this.token = token;
  }

  async request(query, variables = {}) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.errors?.length) {
      const messages = (body.errors || []).map(e => e.message).join("; ");
      throw new Error(messages || `Railway API HTTP ${response.status}`);
    }
    if (!body.data) throw new Error("Railway API tidak mengembalikan data.");
    return body.data;
  }

  async validateAccountToken() {
    const data = await this.request(`query { me { id name email } }`);
    if (!data.me) throw new Error("Token bukan Account API Token atau tidak memiliki akses.");
    return data.me;
  }

  async createVps({ projectName, serviceName, image, password, hostname }) {
    const p = await this.request(
      `mutation projectCreate($input: ProjectCreateInput!) {
        projectCreate(input: $input) { id name }
      }`,
      { input: { name: projectName } }
    );
    const project = p.projectCreate;
    if (!project?.id) throw new Error("Railway gagal membuat project.");

    let envData = await this.request(
      `query environments($projectId: String!) {
        environments(projectId: $projectId) {
          edges { node { id name } }
        }
      }`,
      { projectId: project.id }
    );
    let environment = envData.environments?.edges?.map(e => e.node).find(e => e.name === "production")
      || envData.environments?.edges?.[0]?.node;

    if (!environment) {
      const created = await this.request(
        `mutation environmentCreate($input: EnvironmentCreateInput!) {
          environmentCreate(input: $input) { id name }
        }`,
        { input: { projectId: project.id, name: "production" } }
      );
      environment = created.environmentCreate;
    }
    if (!environment?.id) throw new Error("Environment Railway tidak ditemukan.");

    const s = await this.request(
      `mutation serviceCreate($input: ServiceCreateInput!) {
        serviceCreate(input: $input) { id name }
      }`,
      { input: { projectId: project.id, name: serviceName, source: { image } } }
    );
    const service = s.serviceCreate;
    if (!service?.id) throw new Error("Railway gagal membuat service.");

    await this.request(
      `mutation variableCollectionUpsert($input: VariableCollectionUpsertInput!) {
        variableCollectionUpsert(input: $input)
      }`,
      {
        input: {
          projectId: project.id,
          environmentId: environment.id,
          serviceId: service.id,
          variables: {
            ROOT_PASSWORD: password,
            HOSTNAME: hostname,
          },
        },
      }
    );

    await this.request(
      `mutation serviceInstanceDeployV2($serviceId: String!, $environmentId: String!) {
        serviceInstanceDeployV2(serviceId: $serviceId, environmentId: $environmentId)
      }`,
      { serviceId: service.id, environmentId: environment.id }
    );

    return {
      projectId: project.id,
      serviceId: service.id,
      environmentId: environment.id,
      status: "DEPLOYING",
    };
  }

  async restartService(serviceId, environmentId) {
    return this.request(
      `mutation serviceInstanceRedeploy($serviceId: String!, $environmentId: String!) {
        serviceInstanceRedeploy(serviceId: $serviceId, environmentId: $environmentId)
      }`,
      { serviceId, environmentId }
    );
  }

  async deleteProject(projectId) {
    return this.request(
      `mutation projectDelete($id: String!) { projectDelete(id: $id) }`,
      { id: projectId }
    );
  }
}

module.exports = { RailwayAPI };
