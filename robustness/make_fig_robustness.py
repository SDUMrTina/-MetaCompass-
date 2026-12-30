import csv, matplotlib, logging
matplotlib.use('Agg'); import matplotlib.pyplot as plt, numpy as np
logging.getLogger('matplotlib.font_manager').setLevel(logging.ERROR)
plt.rcParams.update({'font.family':['Liberation Sans'],'font.size':8.5,'axes.linewidth':0.7,
 'xtick.major.width':0.7,'ytick.major.width':0.7,'mathtext.fontset':'custom','mathtext.rm':'Liberation Sans',
 'mathtext.it':'Liberation Sans:italic'})
IDS=['C1_P4','C1_dP400','C1_dP380','C1_dP420','C1_L','C1_R1','C2_l','C2_d1','C2_d2']
LAB={'C1_P4':'P, δ = 40 µm','C1_dP400':'δ, P = 400 µm','C1_dP380':'δ, P = 380 µm','C1_dP420':'δ, P = 420 µm',
     'C1_L':'L, P = 400 µm','C1_R1':'R$_1$, P = 400 µm','C2_l':'l, no gap','C2_d1':'δ, one gap','C2_d2':'δ$_2$, two gaps'}
COL={'C1_P4':'#1F4E79','C1_dP400':'#4F81BD','C1_dP380':'#7FB2E5','C1_dP420':'#9DC3E6',
     'C1_L':'#5B9BD5','C1_R1':'#2E75B6','C2_l':'#C0504D','C2_d1':'#E08A2C','C2_d2':'#F2C14E'}
MK={'C1_P4':'o','C1_dP400':'s','C1_dP380':'^','C1_dP420':'D','C1_L':'v','C1_R1':'P','C2_l':'o','C2_d1':'s','C2_d2':'^'}
nz=list(csv.DictReader(open('noise_results.csv'))); sp=list(csv.DictReader(open('sparse_results.csv')))
fig,(a,b)=plt.subplots(1,2,figsize=(7.2,3.0),gridspec_kw=dict(width_ratios=[1.15,1]))
fig.subplots_adjust(left=0.085,right=0.985,bottom=0.17,top=0.88,wspace=0.32)
lev=sorted(set(float(r['sigma_pct']) for r in nz))
x=np.array([0]+lev)
for i in IDS:
    y=[100]+[float(r['role_agree_pct']) for r in nz if r['sweep']==i]
    a.plot(x,y,marker=MK[i],ms=3.5,lw=1,color=COL[i],label=LAB[i])
ov=[100]+[np.mean([float(r['role_agree_pct']) for r in nz if float(r['sigma_pct'])==l]) for l in lev]
a.plot(x,ov,color='k',lw=1.8,ls='--',label='all sweeps')
a.set_xlabel('Noise level σ (% of full scale)'); a.set_ylabel('Role agreement (%)')
a.set_xlim(-0.1,5.2); a.set_ylim(-3,105)
a.legend(fontsize=6.5,frameon=False,loc='lower left',ncol=1,handlelength=2.2)
a.text(0.97,1.07,'(a)',transform=a.transAxes,fontweight='bold',ha='right',va='top',fontsize=9)
for s in ('top','right'): a.spines[s].set_visible(False); b.spines[s].set_visible(False)
w=0.36; xs=np.arange(len(IDS))
for k,(K,c) in enumerate([('3','#9DB9D5'),('4','#1F4E79')]):
    vals=[]; ns=[]
    for i in IDS:
        rows=[r for r in sp if r['sweep']==i and r['K']==K and r['endpoints_only']=='false']
        if rows:
            vals.append(float(rows[0]['agree_pct'])); ns.append(int(rows[0]['total']))
        else:
            vals.append(np.nan); ns.append(0)
    bars=b.bar(xs+(k-0.5)*w,vals,w,color=c,label=f'K = {K}')
    for xx,v,n in zip(xs+(k-0.5)*w,vals,ns):
        if n: b.text(xx,v+1.5,str(n),ha='center',va='bottom',fontsize=6.0,color='#333')
b.set_xticks(xs); b.set_xticklabels([LAB[i] for i in IDS],rotation=30,ha='right',fontsize=7.0)
b.set_ylabel('Role agreement (%)'); b.set_ylim(0,105); b.set_yticks([0,20,40,60,80,100])
b.legend(fontsize=7.5,frameon=False,loc='lower center',bbox_to_anchor=(0.55,1.0),ncol=2,borderaxespad=0.2)
b.text(-0.02,1.07,'(b)',transform=b.transAxes,fontweight='bold',ha='left',va='top',fontsize=9)
fig.subplots_adjust(bottom=0.30)
for e in ('png','pdf','svg'): fig.savefig(f'Fig6_robustness.{e}',dpi=600)
print('ok')
