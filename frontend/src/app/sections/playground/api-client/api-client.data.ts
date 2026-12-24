export type ApiEndpoint = '/api/v1/profile' | '/api/v1/skills' | '/api/v1/experience';

/** Canned responses for the mock API client. */
export const API_RESPONSES: Record<ApiEndpoint, object> = {
  '/api/v1/profile': {
    status: 'success',
    data: {
      name: 'Kumar Aditya',
      experience: '4+ Years',
      role: 'Senior Java & Spring Boot Engineer',
      certifications: [
        'AWS Certified Data Engineer - Associate',
        'AWS Certified Solutions Architect - Associate',
      ],
      interests: ['Backend Scaling', 'DevOps', 'Data Lakehouse Pipelines'],
    },
  },
  '/api/v1/skills': {
    status: 'success',
    data: {
      languages: ['Java', 'TypeScript', 'SQL', 'Bash'],
      backend: ['Spring Boot', 'Spring Cloud', 'Kafka', 'Redis'],
      databases: ['PostgreSQL', 'MongoDB', 'Apache Iceberg', 'Amazon Aurora', 'MS-SQL'],
      devops: ['AWS', 'Kubernetes', 'Docker', 'Jenkins', 'Terraform', 'GitHub Actions'],
    },
  },
  '/api/v1/experience': {
    status: 'success',
    data: {
      current: 'Senior Software Engineer at MindWise Technologies',
      previous: [
        'Software Engineer at MindWise Technologies',
        'Software Engineer at AppVin Technologies / Moove',
        'Software Engineer at CardByte',
        'Full-stack Developer at Azu',
      ],
    },
  },
};
