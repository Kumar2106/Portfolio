import { Component, signal, Inject, effect, computed, OnDestroy } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-root',
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnDestroy {
  // Public contact email
  readonly contactEmail = 'ka09934147002@gmail.com';

  // Theme state
  protected readonly theme = signal<'dark' | 'light'>('dark');
  
  // Theme selection prompt overlay states
  protected readonly showThemePrompt = signal<boolean>(false);
  protected readonly themePromptClosing = signal<boolean>(false);

  // Mobile menu state
  protected readonly mobileMenuOpen = signal<boolean>(false);

  // Tech Stack Tabs
  protected readonly activeTab = signal<'backend' | 'cloud' | 'databases' | 'devops' | 'integrations'>('backend');

  // Playground Tab State
  protected readonly activePlaygroundTab = signal<'architecture' | 'calculator' | 'api' | 'pipeline'>('architecture');

  // Interactive Hosting Diagram Highlight State
  protected readonly hoveredHostingNode = signal<string | null>(null);

  // --- Calculator Widget States ---
  protected readonly ec2Instances = signal<number>(8);
  protected readonly s3Storage = signal<number>(12); // in TB
  protected readonly auroraInstances = signal<number>(4);

  // Calculated Costs & Savings
  protected readonly unoptimizedCost = computed(() => {
    return (this.ec2Instances() * 144) + (this.s3Storage() * 23) + (this.auroraInstances() * 260);
  });
  
  protected readonly optimizedCost = computed(() => {
    // 28% AWS savings based on solutions architecture optimization rules
    return Math.round(this.unoptimizedCost() * 0.72);
  });

  protected readonly monthlySavings = computed(() => {
    return this.unoptimizedCost() - this.optimizedCost();
  });

  protected readonly annualSavings = computed(() => {
    return this.monthlySavings() * 12;
  });

  // --- API Playground States ---
  protected readonly apiEndpoint = signal<string>('/api/v1/profile');
  protected readonly apiLoading = signal<boolean>(false);
  protected readonly apiResponse = signal<string>('');

  // --- Pipeline Simulator States ---
  protected readonly pipelineStatus = signal<'idle' | 'running' | 'success'>('idle');
  protected readonly pipelineProgress = signal<number>(0);
  protected readonly pipelineLogs = signal<string[]>([]);
  protected readonly activeStage = signal<number>(0); // 0: Idle, 1: Lint, 2: Test, 3: Build, 4: Push, 5: Deploy

  private pipelineTimerRefs: any[] = [];

  // Contact Form Model
  protected readonly contactForm = {
    name: signal(''),
    email: signal(''),
    message: signal(''),
    website: signal('')
  };
  private formStartedAt = Date.now();

  // Form submission status
  protected readonly formStatus = signal<'idle' | 'sending' | 'success' | 'error'>('idle');
  protected readonly formErrorMessage = signal<string>('');
  private readonly contactApiUrl = (() => {
    if (typeof window !== 'undefined' && (window as any)?.__ENV?.CONTACT_API_URL) {
      return (window as any).__ENV.CONTACT_API_URL;
    }
    // In local development or testing environments, default to local simulation (empty URL)
    if (
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '')
    ) {
      return '';
    }
    // On deployed environments, route to live AWS Contact API
    return 'https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com/prod/contact';
  })();
  protected readonly formErrors = {
    name: signal(false),
    email: signal(false),
    message: signal(false)
  };

  constructor(@Inject(DOCUMENT) private document: Document) {
    // Check if the user has a saved theme preference
    let savedTheme: string | null = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
        savedTheme = window.localStorage.getItem('user-theme');
      }
    } catch (e) {
      // Suppress logs in testing environments
    }

    if (savedTheme === 'light' || savedTheme === 'dark') {
      this.theme.set(savedTheme);
      this.showThemePrompt.set(false);
    } else {
      // Show theme prompt modal on first visit
      this.showThemePrompt.set(true);
    }

    // Sync theme signal to body class
    effect(() => {
      const currentTheme = this.theme();
      const body = this.document.body;
      if (currentTheme === 'light') {
        body.classList.add('light-theme');
      } else {
        body.classList.remove('light-theme');
      }
    });

    // Sync theme prompt and mobile menu state to body scroll lock
    effect(() => {
      const active = this.showThemePrompt() || this.mobileMenuOpen();
      const body = this.document.body;
      if (active) {
        body.classList.add('modal-active');
      } else {
        body.classList.remove('modal-active');
      }
    });

    // Populate initial API response
    this.updateApiResponse();
  }

  ngOnDestroy(): void {
    this.clearPipelineTimers();
  }

  // Toggle theme method and persist choice
  protected toggleTheme(): void {
    const nextTheme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(nextTheme);
    try {
      if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
        window.localStorage.setItem('user-theme', nextTheme);
      }
    } catch (e) {
      // Suppress logs in testing environments
    }
  }

  // Handle theme choice from the modal prompt
  protected selectInitialTheme(selected: 'dark' | 'light'): void {
    this.theme.set(selected);
    try {
      if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
        window.localStorage.setItem('user-theme', selected);
      }
    } catch (e) {
      // Suppress logs in testing environments
    }

    // Trigger smooth fade closing animation
    this.themePromptClosing.set(true);
    setTimeout(() => {
      this.showThemePrompt.set(false);
      this.themePromptClosing.set(false);
    }, 400); // Matches CSS transition duration
  }

  // Mobile Menu actions
  protected toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  // Method to set active tab
  protected setActiveTab(tab: 'backend' | 'cloud' | 'databases' | 'devops' | 'integrations'): void {
    this.activeTab.set(tab);
  }

  // Set active playground tab
  protected setActivePlaygroundTab(tab: 'architecture' | 'calculator' | 'api' | 'pipeline'): void {
    this.activePlaygroundTab.set(tab);
    if (tab === 'api') {
      this.updateApiResponse();
    }
  }

  // --- API Simulator Actions ---
  protected updateApiResponse(): void {
    const endpoint = this.apiEndpoint();
    let resObj = {};

    switch (endpoint) {
      case '/api/v1/profile':
        resObj = {
          status: 'success',
          data: {
            name: 'Kumar Aditya',
            experience: '4+ Years',
            role: 'Senior Java & Spring Boot Engineer',
            certifications: ['AWS Certified Solutions Architect - Associate'],
            interests: ['Backend Scaling', 'DevOps', 'Data Lakehouse Pipelines']
          }
        };
        break;
      case '/api/v1/skills':
        resObj = {
          status: 'success',
          data: {
            languages: ['Java', 'TypeScript', 'SQL', 'Bash'],
            backend: ['Spring Boot', 'Spring Cloud', 'Kafka', 'Redis'],
            databases: ['PostgreSQL', 'MongoDB', 'Apache Iceberg', 'Amazon Aurora', 'MS-SQL'],
            devops: ['AWS', 'Kubernetes', 'Docker', 'Jenkins', 'Terraform', 'GitHub Actions']
          }
        };
        break;
      case '/api/v1/experience':
        resObj = {
          status: 'success',
          data: {
            current: 'Senior Software Engineer at MindWise Technologies',
            previous: [
              'Software Engineer at MindWise Technologies',
              'Software Engineer at AppVin Technologies / Moove',
              'Software Engineer at CardByte',
              'Full-stack Developer at Azu'
            ]
          }
        };
        break;
    }

    this.apiResponse.set(JSON.stringify(resObj, null, 2));
  }

  protected triggerApiRequest(): void {
    this.apiLoading.set(true);
    setTimeout(() => {
      this.updateApiResponse();
      this.apiLoading.set(false);
    }, 600);
  }

  // --- DevOps Pipeline Actions ---
  protected triggerPipelineDemo(): void {
    this.clearPipelineTimers();
    this.pipelineStatus.set('running');
    this.pipelineProgress.set(0);
    this.pipelineLogs.set([]);
    this.activeStage.set(1);

    const logSteps = [
      { delay: 100, progress: 5, log: '➔ Starting Jenkins Pipeline run #412...' },
      { delay: 400, progress: 10, log: '➔ [STAGE 1] Code Linting: npm run lint' },
      { delay: 800, progress: 20, log: '  ✔ All source files formatted correctly.' },
      { delay: 1200, progress: 25, log: '➔ [STAGE 2] JUnit Tests: mvn clean test' },
      { delay: 1700, progress: 35, log: '  ✔ Running AppTestSuite (48 test cases)' },
      { delay: 2200, progress: 45, log: '  ✔ Tests passed successfully. [0.42s]' },
      { delay: 2600, progress: 50, log: '➔ [STAGE 3] Dockerize: docker build -t backend:latest .' },
      { delay: 3100, progress: 60, log: '  ✔ Step 1/4: FROM openjdk:21-slim' },
      { delay: 3500, progress: 68, log: '  ✔ Step 4/4: ENTRYPOINT ["java", "-jar", "app.jar"]' },
      { delay: 4000, progress: 75, log: '➔ [STAGE 4] Push ECR: docker push 123456789012.dkr.ecr.ap-south-1.amazonaws.com/backend:latest' },
      { delay: 4600, progress: 85, log: '  ✔ Image backend:latest pushed to AWS Elastic Container Registry.' },
      { delay: 5100, progress: 90, log: '➔ [STAGE 5] Deploy ECS: aws ecs update-service --cluster prod-cluster --service web' },
      { delay: 5700, progress: 95, log: '  ✔ Desired task count running. Rolling update finished.' },
      { delay: 6300, progress: 100, log: '➔ Pipeline Run SUCCESSFUL. Service healthy behind the ALB (prod-cluster/web).' }
    ];

    logSteps.forEach((step, idx) => {
      const timer = setTimeout(() => {
        this.pipelineProgress.set(step.progress);
        this.pipelineLogs.update(prev => [...prev, step.log]);
        
        // Update stage thresholds
        if (step.progress >= 90) {
          this.activeStage.set(5); // Deploy
        } else if (step.progress >= 70) {
          this.activeStage.set(4); // Push
        } else if (step.progress >= 50) {
          this.activeStage.set(3); // Build
        } else if (step.progress >= 25) {
          this.activeStage.set(2); // Test
        } else {
          this.activeStage.set(1); // Lint
        }

        // Complete pipeline
        if (idx === logSteps.length - 1) {
          this.pipelineStatus.set('success');
        }
      }, step.delay);

      this.pipelineTimerRefs.push(timer);
    });
  }

  private clearPipelineTimers(): void {
    this.pipelineTimerRefs.forEach(t => clearTimeout(t));
    this.pipelineTimerRefs = [];
  }

  // --- Contact Form Actions ---
  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    
    // Reset status & errors
    this.formStatus.set('idle');
    this.formErrorMessage.set('');
    this.formErrors.name.set(false);
    this.formErrors.email.set(false);
    this.formErrors.message.set(false);

    let hasErrors = false;

    // Basic Validation
    if (!this.contactForm.name().trim()) {
      this.formErrors.name.set(true);
      hasErrors = true;
    }

    // Same pattern as the backend: domain labels exclude '.', so it can't backtrack polynomially
    const emailRegex = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
    const email = this.contactForm.email().trim();
    if (!email || !emailRegex.test(email)) {
      this.formErrors.email.set(true);
      hasErrors = true;
    }

    if (!this.contactForm.message().trim()) {
      this.formErrors.message.set(true);
      hasErrors = true;
    }

    if (hasErrors) {
      return;
    }

    this.formStatus.set('sending');

    const payload = {
      name: this.contactForm.name().trim(),
      email: this.contactForm.email().trim(),
      message: this.contactForm.message().trim(),
      website: this.contactForm.website(),
      elapsedMs: Date.now() - this.formStartedAt,
    };

    // If Contact API URL is configured (API Gateway), send to Lambda
    if (this.contactApiUrl) {
      try {
        const response = await fetch(this.contactApiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        if (response.ok) {
          this.formStatus.set('success');
          this.contactForm.name.set('');
          this.contactForm.email.set('');
          this.contactForm.message.set('');
          this.contactForm.website.set('');
          this.formStartedAt = Date.now();
        } else if (response.status === 429) {
          this.formErrorMessage.set('Too many messages are being sent right now. Please wait a few seconds and try again.');
          this.formStatus.set('error');
        } else {
          const data = await response.json().catch(() => ({}));
          this.formErrorMessage.set(data?.error || 'Failed to deliver message. Please try again.');
          this.formStatus.set('error');
        }
      } catch {
        this.formErrorMessage.set(`Network error. Please try again or email ${this.contactEmail} directly.`);
        this.formStatus.set('error');
      }
    } else {
      // Local development simulation fallback
      setTimeout(() => {
        this.formStatus.set('success');
        this.contactForm.name.set('');
        this.contactForm.email.set('');
        this.contactForm.message.set('');
        this.contactForm.website.set('');
        this.formStartedAt = Date.now();
      }, 1000);
    }
  }
}
