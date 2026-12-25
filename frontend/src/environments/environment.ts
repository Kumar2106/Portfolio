/** Production settings. `ng serve` and `ng test` use environment.development.ts instead (angular.json). */
export const environment = {
  /**
   * Where the contact form posts: the SAM output ContactApiEndpoint of stack portfolio-contact-api.
   * The CSP in src/index.html must allow its origin.
   */
  contactApiUrl: 'https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com/prod/contact',
  /** GET route of the same API: live status of the showcased projects. */
  statusApiUrl: 'https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com/prod/status',
};
